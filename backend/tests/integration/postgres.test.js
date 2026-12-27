import { publisherAdapters } from '../../src/modules/collection/publishers.js'
import { z } from 'zod'
import { createServices } from '../../src/services.js'
import { randomUUID } from 'node:crypto'
import { it, expect } from 'vitest'
import { createDatabase } from '../../src/database/client.js'
import { approveFact, incrementUsage, publishRevision } from '../../src/database/integrity.js'

const connection = process.env.TEST_DATABASE_URL
function disposableDatabase() {
  const url = new URL(connection)
  if (!['postgres:', 'postgresql:'].includes(url.protocol) || !['localhost','127.0.0.1','[::1]'].includes(url.hostname)
    || !/^\/[a-z0-9_]+_test$/.test(url.pathname) || url.search || url.hash) throw new Error('Disposable local _test URL required')
  return createDatabase(connection)
}

it.skipIf(!connection)('serializes competing writes through the PostgreSQL adapter', async () => {
  const db = disposableDatabase()
  const client = db.client
  const marker = randomUUID()
  try {
    await db.probe()
    const source = await client.source.create({ data: {
      name: 'Synthetic', slug: marker, baseUrl: 'https://example.invalid', type: 'NEWS', adapterKey: 'fixture'
    } })
    const canonicalUrl = 'https://example.invalid/' + marker
    const article = await client.article.create({ data: {
      sourceId: source.id, canonicalUrl, originalUrl: canonicalUrl, title: 'Fixture', normalizedTitle: 'fixture'
    } })
    const version = await client.articleVersion.create({ data: {
      articleId: article.id, title: article.title, publisher: source.name, versionNumber: 1, canonicalUrl
    } })
    const fact = await client.fact.create({ data: { statement: 'Synthetic claim' } })
    const evidence = { factId: fact.id, articleVersionId: version.id, evidenceType: 'test' }
    const support = await client.factEvidence.create({ data: { ...evidence, supports: true } })
    const approval = { factId: fact.id, supportId: support.id, expectedRevision: 1, reason: 'Reviewed fixture' }
    const outcomes = await Promise.allSettled([approveFact(client, approval), approveFact(client, approval)])
    expect(outcomes.filter(result => result.status === 'fulfilled')).toHaveLength(1)
    const conflict = await client.factEvidence.create({ data: { ...evidence, supports: false } })
    await expect(approveFact(client, { ...approval, expectedRevision: 3 })).rejects.toThrow(/unresolved/)
    const reviewed = await approveFact(client, { ...approval, expectedRevision: 3, resolvedEvidenceIds: [conflict.id] })
    expect(reviewed.status).toBe('VERIFIED')
    const day = new Date('2026-12-27T00:00:00Z')
    const report = await client.report.create({ data: { type: 'DAILY', periodStart: day, periodEnd: day } })
    const revision = await client.reportRevision.create({ data: {
      reportId: report.id, revisionNumber: 1, status: 'READY', title: 'Fixture', content: {}
    } })
    const members = [{ articleVersionId: version.id, score: 80, factIds: [fact.id] }]
    const publications = await Promise.allSettled([publishRevision(client, revision.id, members), publishRevision(client, revision.id, members)])
    expect(publications.filter(r => r.status === 'fulfilled')).toHaveLength(1)
    const usage = { provider: 'GROQ', model: marker, at: day, success: true }
    await Promise.all(Array.from({ length: 6 }, () => incrementUsage(client, usage)))
    expect((await client.aIUsage.findFirstOrThrow({ where: { model: marker } })).requestCount).toBe(6)
  } finally {
    await db.close()
  }
}, 30000)

it.skipIf(!connection)('admits just one concurrent source claim and commits a single checkpoint', async () => {
  const db = disposableDatabase()
  const adapter = {
    key: 'test-adapter', type: 'NEWS', baseUrls: ['https://example.invalid/'],
    config: z.strictObject({}), collect: async () => []
  }
  const { sources } = createServices(db.client, { adapters: [adapter] })
  try {
    const { id } = await sources.register({
      name: 'Polling fixture', slug: randomUUID(), type: 'NEWS',
      adapterKey: adapter.key, baseUrl: adapter.baseUrls[0]
    })
    await sources.setPermission(id, 'METADATA_ONLY')
    await sources.update(id, { status: 'ACTIVE', pollingEnabled: true })
    const claims = await Promise.allSettled([sources.start(id), sources.start(id)])
    expect(claims.filter(row => row.status === 'fulfilled')).toHaveLength(1)
    expect(claims.find(row => row.status === 'rejected').reason.code).toBe('SOURCE_BUSY')
    const { run } = claims.find(row => row.status === 'fulfilled').value
    const done = { status: 'COMPLETED', checkpoint: { cursor: 'fixture' } }
    const results = await Promise.allSettled([sources.finish(id, run.id, done), sources.finish(id, run.id, done)])
    expect(results.filter(row => row.status === 'fulfilled')).toHaveLength(1)
    expect(results.find(row => row.status === 'rejected').reason.code).toBe('STALE_RUN')
    expect((await sources.runs(id)).items).toHaveLength(1)
    expect((await sources.health(id)).latestRun.status).toBe('COMPLETED')
    expect(await db.client.ingestionCursor.findUniqueOrThrow({ where: { sourceId: id } })).toMatchObject({ cursor: 'fixture' })
  } finally {
    await db.close()
  }
}, 30000)

it.skipIf(!connection)('persists a permitted feed exactly once on native PostgreSQL replay', async () => {
  const db = disposableDatabase()
  let time = new Date()
  let headline = 'Fixture'
  const { adapters, registrations } = publisherAdapters({ rbi: 'https://rbi.org.in/synthetic.xml' },
    async () => '<rss><channel><item><title>' + headline + '</title><link>/fixture</link><description>Private marker</description></item></channel></rss>')
  const { sources, collection } = createServices(db.client, { adapters, now: () => time })
  try {
    const { id } = await sources.register({ ...registrations[0], slug: randomUUID() })
    await sources.setPermission(id, 'METADATA_ONLY')
    await sources.update(id, { status: 'ACTIVE', pollingEnabled: true, requestIntervalSec: 1 })
    expect(await collection.run(id)).toMatchObject({ status: 'COMPLETED', inserted: 1 })
    time = new Date(+time + 2000)
    expect(await collection.run(id)).toMatchObject({ status: 'COMPLETED', inserted: 0, duplicates: 1 })
    const article = await db.client.article.findFirstOrThrow({ where: { sourceId: id } })
    expect(article.description).toBeNull()
    const versions = await db.client.articleVersion.findMany({ where: { articleId: article.id } })
    expect(versions).toHaveLength(1)
    expect(JSON.stringify(versions)).not.toContain('Private marker')
    const { classification } = createServices(db.client)
    const attempts = await Promise.all([classification.classify(article.id), classification.classify(article.id)])
    expect(attempts.filter(result => result.reused)).toHaveLength(1)
    expect(attempts[0].decision.isRelevant).toBe(false)
    expect(await classification.history(article.id)).toHaveLength(1)
    headline = 'SBI issues new guidelines for UPI'
    time = new Date(+time + 2000)
    expect(await collection.run(id)).toMatchObject({ inserted: 0, duplicates: 0 })
    const captures = await db.client.articleVersion.findMany({
      where: { articleId: article.id }, orderBy: { versionNumber: 'asc' }
    })
    expect(captures.map(version => version.title)).toEqual(['Fixture', headline])
    expect(captures[0]).toEqual(versions[0])
    const pending = await db.client.article.findUniqueOrThrow({ where: { id: article.id } })
    expect(pending).toMatchObject({ status: 'NORMALIZED', rejectionReason: null, relevanceReason: null })
    const updated = await classification.classify(article.id)
    expect(updated.decision.isRelevant).toBe(true)
    expect(updated.articleVersionId).toBe(captures[1].id)
    const history = await classification.history(article.id)
    expect(history).toHaveLength(2)
    expect(history.map(row => row.articleVersionId)).toContain(versions[0].id)
    const links = await db.client.articleCategory.findMany({ where: { articleVersionId: captures[1].id } })
    expect(links).toHaveLength(updated.decision.categories.length)
    expect(await db.client.articleEntity.count({ where: { articleId: article.id } })).toBe(1)
    expect((await classification.classify(article.id)).reused).toBe(true)
    expect(await classification.history(article.id)).toHaveLength(2)
  } finally {
    await db.close()
  }
}, 30000)
