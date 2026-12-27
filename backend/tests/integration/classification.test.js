import { expect, it, vi } from 'vitest'
import { createServices } from '../../src/services.js'
import { Prisma } from '@prisma/client'
import { classificationService } from '../../src/modules/classification/classification.service.js'
import { ruleVersion } from '../../src/modules/classification/rules.js'

function fixture() {
  const state = {
    source: { permission: 'METADATA_ONLY', adapterKey: 'rbi', type: 'OFFICIAL', baseUrl: 'https://rbi.org.in/' },
    article: { id: 'a1', status: 'NORMALIZED' },
    capture: { id: 'v1', versionNumber: 1, canonicalUrl: 'https://www.rbi.org.in/a', title: 'General notice',
      metadata: { description: 'RBI releases UPI limits' }, content: 'IRDAI releases insurance guidelines' },
    history: []
  }
  const repo = {
    lock: async () => state,
    latest: vi.fn(async () => state.capture),
    previous: async id => state.history.filter(row => row.id === id).at(-1)?.result,
    assignCategories: vi.fn(),
    replaceMentions: vi.fn(),
    save: vi.fn(async (_, id, result) => {
      state.history.push({ id, result })
      state.article.status = result.isRelevant ? 'PROCESSED' : 'REJECTED'
    }),
    pending: vi.fn(async () => [{ id: 'a1' }]),
    history: vi.fn(async () => state.history)
  }
  const write = vi.fn(work => work(repo))
  const service = classificationService({ write, read: work => work(repo) })
  return { service, repo, state, write }
}

it('only considers permitted fields from the latest capture and rechecks permission changes', async () => {
  const { service, state, repo } = fixture()
  const first = await service.classify('a1')
  expect(first.decision).toMatchObject({ isRelevant: false, fields: ['title'] })
  expect(repo.latest).toHaveBeenCalledWith('a1', { metadata: true, excerpts: false, fullContent: false })
  state.source.permission = 'EXCERPTS_ONLY'
  const second = await service.classify('a1')
  expect(second.decision.fields).toEqual(['title', 'description'])
  expect(second.decision.entityKeys).toEqual(['RBI'])
  state.source.permission = 'FULL_CONTENT_ALLOWED'
  const third = await service.classify('a1')
  expect(third.decision.entityKeys).toContain('IRDAI')
  expect(state.history).toHaveLength(3)
  state.source.permission = 'UNKNOWN'
  await expect(service.classify('a1')).rejects.toMatchObject({ code: 'CLASSIFICATION_RESTRICTED' })
  expect(repo.latest).toHaveBeenCalledTimes(3)
})

it.each([
  [{}, 'https://rbi.org.in/notice', true],
  [{}, 'https://www.rbi.org.in/notice', true],
  [{ type: 'NEWS' }, 'https://rbi.org.in/notice', false],
  [{ adapterKey: 'pib' }, 'https://rbi.org.in/notice', false],
  [{ baseUrl: 'https://rbi.org.in.attacker.invalid/' }, 'https://rbi.org.in/notice', false],
  [{}, 'https://rbi.org.in.attacker.invalid/', false],
  [{}, 'https://evil.invalid@rbi.org.in/', false],
  [{}, 'http://rbi.org.in/notice', false],
  [{}, 'https://rbi.org.in:444/notice', false],
  [{}, 'invalid', false]
])('checks publisher provenance %o %s', async (source, url, permitted) => {
  const { service, state } = fixture()
  Object.assign(state.source, source)
  state.capture.canonicalUrl = url
  state.capture.title = 'Master directions on revised reporting'
  const { decision } = await service.classify('a1')
  expect(decision.officialOverride).toBe(permitted)
  expect(decision.isRelevant).toBe(permitted)
})

it('reuses the result on replay, records corrections and clears only owned mentions', async () => {
  const { service, state, repo } = fixture()
  state.capture.title = 'State Bank of India publishes digital lending guidelines'
  const first = await service.classify('a1')
  expect(first.decision.entityKeys).toEqual(['SBI'])
  expect((await service.classify('a1')).reused).toBe(true)
  expect(repo.save).toHaveBeenCalledTimes(1)
  state.capture = { ...state.capture, id: 'v2', versionNumber: 2, title: 'Fixture about birds' }
  state.article.status = 'NORMALIZED'
  const correction = await service.classify('a1')
  expect(correction).toMatchObject({ articleVersionId: 'v2', reused: false, decision: { isRelevant: false } })
  expect(repo.replaceMentions).toHaveBeenLastCalledWith('a1', [])
  expect(await service.history('a1')).toEqual([{ id: 'v1', result: first.decision }, { id: 'v2', result: correction.decision }])
})

it('skips work claimed by another batch and rejects invalid limits before storage', async () => {
  const { service, state, repo, write } = fixture()
  for (const limit of [0, 101, '2', 2.5]) await expect(service.pending(limit)).rejects.toMatchObject({ code: 'INVALID_INPUT' })
  await expect(service.classify('   ')).rejects.toMatchObject({ code: 'INVALID_INPUT' })
  expect(write).not.toHaveBeenCalled()
  expect(repo.pending).not.toHaveBeenCalled()
  state.article.status = 'PROCESSED'
  const result = await service.pending()
  expect(result.skipped).toBe(1)
  expect(repo.latest).not.toHaveBeenCalled()
})

function transactionFixture() {
  const version = { id: 'v', title: 'RBI issues UPI guidelines for SBI', canonicalUrl: 'https://rbi.org.in/x', versionNumber: 1 }
  const tx = {
    $queryRaw: vi.fn().mockResolvedValueOnce([{ permission: 'METADATA_ONLY', type: 'NEWS', adapterKey: 'test' }])
      .mockResolvedValueOnce([{ id: 'a', status: 'NORMALIZED' }]),
    articleVersion: { findFirstOrThrow: vi.fn().mockResolvedValue(version) },
    articleProcessingRun: { findFirst: vi.fn().mockResolvedValue(null), create: vi.fn() },
    category: { createMany: vi.fn(), findMany: vi.fn(({ where }) => where.slug.in.map(slug => ({ slug, id: slug }))) },
    articleCategory: { createMany: vi.fn() },
    entity: { createMany: vi.fn(), findMany: vi.fn(() => [{ id: 'rbi' }, { id: 'sbi' }]) },
    articleEntity: { deleteMany: vi.fn(), createMany: vi.fn() },
    article: { update: vi.fn() }
  }
  const client = { $transaction: vi.fn(work => work(tx)) }
  return { client, tx, services: createServices(client) }
}

it('writes decisions, explanations and entity mentions within the locked transaction', async () => {
  const { services, tx, client } = transactionFixture()
  const result = await services.classification.classify('a')
  expect(client.$transaction).toHaveBeenCalledTimes(1)
  expect(tx.$queryRaw.mock.calls[0][0].join('?')).toContain('FOR SHARE')
  expect(tx.$queryRaw.mock.calls[1][0].join('?')).toContain('FOR UPDATE')
  expect(tx.articleVersion.findFirstOrThrow.mock.calls[0][0]).toMatchObject({
    where: { articleId: 'a' }, orderBy: { versionNumber: 'desc' }, select: { metadata: false, content: false }
  })
  const labels = tx.articleCategory.createMany.mock.calls[0][0].data
  expect(labels).toHaveLength(result.decision.categories.length)
  for (const label of labels) {
    expect(label).toMatchObject({ ruleVersion, articleVersionId: 'v', explanation: expect.stringContaining('@title') })
  }
  expect(tx.articleEntity.deleteMany.mock.calls[0][0].where).toEqual({ articleId: 'a', role: 'BFSI_RULE_MENTION' })
  expect(tx.articleProcessingRun.create.mock.calls[0][0].data).toMatchObject({
    stage: 'BFSI_CLASSIFICATION', articleVersionId: 'v', status: 'COMPLETED', result: result.decision
  })
  expect(tx.article.update.mock.calls[0][0].data).toMatchObject({
    status: 'PROCESSED', isRelevant: true, rejectionReason: null, relevanceScore: null
  })
  expect(tx.article.update.mock.calls[0][0].data).not.toHaveProperty('duplicateOfId')
})

it('stops an inactive category from producing a partial decision', async () => {
  const { services, tx } = transactionFixture()
  tx.category.findMany.mockReturnValue([])
  await expect(services.classification.classify('a')).rejects.toMatchObject({ code: 'CATEGORY_INACTIVE' })
  expect(tx.article.update).not.toHaveBeenCalled()
  expect(tx.articleProcessingRun.create).not.toHaveBeenCalled()
})

it('records rejections without category or institution inserts', async () => {
  const { services, tx } = transactionFixture()
  tx.articleVersion.findFirstOrThrow.mockResolvedValueOnce({ id: 'new', versionNumber: 2, title: 'New sports ground opens' })
  await services.classification.classify('a')
  expect(tx.category.createMany).not.toHaveBeenCalled()
  expect(tx.entity.createMany).not.toHaveBeenCalled()
  expect(tx.article.update.mock.calls[0][0].data).toMatchObject({
    status: 'REJECTED', isRelevant: false, rejectionReason: expect.any(String), relevanceReason: null
  })
  expect(tx.articleProcessingRun.create.mock.calls[0][0].data.result.categories).toEqual([])
})
