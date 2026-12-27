import { expect, it, vi } from 'vitest'
import { Prisma } from '@prisma/client'
import { factService } from '../../src/modules/facts/fact.service.js'
import { reportService } from '../../src/modules/reports/report.service.js'
import { databaseCall } from '../../src/database/transaction.js'
import { approveFact, incrementUsage } from '../../src/database/integrity.js'
import { createServices } from '../../src/services.js'

const review = { factId: 'f', expectedRevision: 2, supportId: 'e', reason: 'Reviewed' }

it('requires matching evidence and an explicit decision for each conflict', async () => {
  const repository = {
    lock: async () => ({ revision: 2 }),
    evidence: async () => [{ id: 'e', supports: true }, { id: 'x', supports: false }],
    recordReview: vi.fn().mockResolvedValue({ status: 'VERIFIED' })
  }
  const facts = factService(work => work(repository))
  for (const resolvedEvidenceIds of [[], ['wrong'], ['x', 'x']]) {
    await expect(facts.approve({ ...review, resolvedEvidenceIds })).rejects.toMatchObject({ code: 'UNRESOLVED_EVIDENCE' })
  }
  await expect(facts.approve({ ...review, expectedRevision: 1 })).rejects.toMatchObject({ code: 'STALE_FACT' })
  await expect(facts.approve({ ...review, resolvedEvidenceIds: ['x'] })).resolves.toEqual({ status: 'VERIFIED' })
  expect(repository.recordReview).toHaveBeenCalledWith(expect.objectContaining({ decision: 'APPROVE' }))
})

it('keeps lock, review and resolution on the transaction client and propagates write failures', async () => {
  const failure = new Error('write failed')
  const tx = {
    $queryRaw: vi.fn().mockResolvedValue([{ revision: 2 }]),
    factEvidence: { findMany: async () => [{ id: 'e', supports: true }, { id: 'x', supports: false }] },
    factReview: { create: vi.fn().mockResolvedValue({ id: 'review' }) },
    factResolution: { createMany: vi.fn().mockRejectedValue(failure) },
    fact: { findUniqueOrThrow: vi.fn() }
  }
  const client = { $transaction: vi.fn(work => work(tx)) }
  await expect(approveFact(client, { ...review, resolvedEvidenceIds: ['x'] })).rejects.toBe(failure)
  expect(tx.$queryRaw.mock.calls[0][0].join('?')).toContain('FOR UPDATE')
  expect(tx.factReview.create.mock.calls[0][0].data).toMatchObject({ reviewer: 'HUMAN', revision: 3 })
  expect(tx.factResolution.createMany).toHaveBeenCalledWith({ data: [{ factId: 'f', reviewId: 'review', evidenceId: 'x' }] })
  expect(tx.fact.findUniqueOrThrow).not.toHaveBeenCalled()
})

it('refuses unready or uncited snapshots before setting published status', async () => {
  const repository = {
    lockRevision: vi.fn().mockResolvedValueOnce({ status: 'PUBLISHED' }).mockResolvedValue({ status: 'READY' }),
    clear: vi.fn(), publish: vi.fn(), add: vi.fn(),
    version: async () => ({ articleId: 'a', title: 'Title', publisher: 'Fixture', canonicalUrl: 'https://example.invalid' }),
    citedFact: vi.fn().mockResolvedValueOnce(null).mockResolvedValue({
      fact: { id: 'f', status: 'VERIFIED', statement: 'Claim' },
      rows: [{ id: 'e', articleVersionId: 'v', supports: true, location: null, articleVersion: { canonicalUrl: 'https://example.invalid' } }]
    })
  }
  const time = new Date('2026-12-27T00:00:00Z')
  const reports = reportService(work => work(repository), () => time)
  const members = [{ articleVersionId: 'v', score: 80, factIds: ['f'] }]
  await expect(reports.publish('r', members)).rejects.toMatchObject({ code: 'REVISION_NOT_READY' })
  expect(repository.clear).not.toHaveBeenCalled()
  await expect(reports.publish('r', members)).rejects.toMatchObject({ code: 'MISSING_CITATION' })
  expect(repository.publish).not.toHaveBeenCalled()
  await reports.publish('r', members)
  expect(repository.add.mock.calls[0][0].snapshot.facts[0]).toMatchObject({
    status: 'VERIFIED', citations: ['https://example.invalid']
  })
  expect(repository.publish).toHaveBeenCalledWith('r', time)
})

it('uses serializable transactions for publication', async () => {
  const client = { $transaction: vi.fn().mockResolvedValue({}) }
  await createServices(client).reports.publish('r', [{ articleVersionId: 'a', factIds: [], score: 1 }])
  expect(client.$transaction).toHaveBeenCalledWith(expect.any(Function), expect.objectContaining({
    isolationLevel: 'Serializable', maxWait: 15000, timeout: 30000
  }))
})

it('normalizes UTC usage dates and binds the model as a parameter', async () => {
  const client = { $queryRaw: vi.fn().mockResolvedValue([{ requestCount: 1 }]) }
  const input = { provider: 'RULE_BASED', model: 'rule-based-v1', at: new Date('2026-12-27T02:00:00+05:30'), success: false }
  expect(await incrementUsage(client, input)).toEqual({ requestCount: 1 })
  const [sql, , provider, model, day, ok, failed] = client.$queryRaw.mock.calls[0]
  expect(sql.join('?')).toContain('ON CONFLICT')
  expect([provider, model, day, ok, failed]).toEqual(['RULE_BASED', input.model, new Date('2026-12-26T00:00:00Z'), 0, 1])
  await expect(incrementUsage(client, { ...input, model: ' ' })).rejects.toMatchObject({ code: 'INVALID_INPUT' })
  expect(client.$queryRaw).toHaveBeenCalledTimes(1)
})

it.each([['P2025', 'MISSING_RESOURCE'], ['P2002', 'WRITE_CONFLICT'], ['P2034', 'WRITE_CONFLICT'], ['P2024', 'DATABASE_UNAVAILABLE']])('translates %s safely', async (code, expected) => {
  const error = new Prisma.PrismaClientKnownRequestError('sensitive', { code, clientVersion: 'test' })
  await expect(databaseCall(() => { throw error })).rejects.toMatchObject({ code: expected })
})
