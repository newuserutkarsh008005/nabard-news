import { expect, it, vi } from 'vitest'
import { clusterService, similarity } from '../../src/modules/developments/cluster.js'
import { developmentRepository } from '../../src/modules/developments/development.repository.js'

function setup(candidates = []) {
  const rows = []
  const tx = {
    hasArticle: vi.fn(async id => rows.some(row => row.articleId === id)),
    candidates: vi.fn(async () => candidates),
    create: vi.fn(async data => ({ id: `d${rows.length + 1}`, ...data })),
    attach: vi.fn(async data => rows.push(data)),
    touch: vi.fn(async () => {})
  }
  const service = clusterService({ repository: { transaction: work => work(tx) }, now: () => new Date('2026-12-27T00:00:00Z') })
  return { service, tx }
}

const item = { articleId: 'a1', versionId: 'v1', title: 'RBI cuts repo rate by 25 basis points', publishedAt: new Date('2026-12-27T00:00:00Z'), categorySlugs: ['monetary-policy'], entityNames: ['reserve bank of india'], isRegulatory: true }

it('computes bounded token overlap and joins a well-supported related event', async () => {
  expect(similarity(item.title, 'RBI cuts repo rate by 25 basis points today')).toBeGreaterThan(0.7)
  const { service, tx } = setup([{ id: 'd-old', title: 'RBI cuts repo rate by 25 basis points today', eventDate: item.publishedAt, categorySlugs: ['monetary-policy'], entityNames: ['reserve bank of india'] }])
  await expect(service.assign(item)).resolves.toMatchObject({ developmentId: 'd-old', created: false })
  expect(tx.attach).toHaveBeenCalledWith(expect.objectContaining({ isPrimary: false }))
})

it('creates a primary development when there is no candidate', async () => {
  const { service, tx } = setup()
  await expect(service.assign(item)).resolves.toMatchObject({ developmentId: 'd1', created: true })
  expect(tx.attach).toHaveBeenCalledWith(expect.objectContaining({ isPrimary: true }))
})

it('does not attach the same article twice', async () => {
  const { service, tx } = setup()
  tx.hasArticle.mockResolvedValue(true)
  await expect(service.assign(item)).rejects.toMatchObject({ code: 'ARTICLE_ALREADY_CLUSTERED' })
  expect(tx.create).not.toHaveBeenCalled()
})

it('queries unclustered non-duplicate processed articles using the Prisma schema fields', async () => {
  const findMany = vi.fn().mockResolvedValue([])
  await developmentRepository({ article: { findMany } }).pending(10)
  expect(findMany).toHaveBeenCalledWith(expect.objectContaining({
    where: { status: 'PROCESSED', duplicateOfId: null, developmentArticle_article: { none: {} } }
  }))
})
