import { expect, it, vi } from 'vitest'
import { createServices } from '../../src/services.js'
import { publisherAdapters } from '../../src/modules/collection/publishers.js'
import { collectionService } from '../../src/modules/collection/collection.service.js'

const feed = items => '<rss><channel>' + items + '</channel></rss>'
const item = '<item><title>Test</title><link>https://rbi.org.in/notice</link><pubDate>2026-12-27T00:15:00Z</pubDate>' +
  '<description>Licensed summary</description><content:encoded>Full body</content:encoded></item>'

function setup(xml, permission = 'METADATA_ONLY') {
  let state = {
    source: { id: 'src', type: 'OFFICIAL', name: 'Reserve Bank of India', slug: 'rbi', adapterKey: 'rbi', config: { feedPath: '/feed.xml' },
      baseUrl: 'https://rbi.org.in/', status: 'ACTIVE', pollingEnabled: true, contentPermission: permission, requestIntervalSec: 10 },
    records: [], captures: [], run: null, checkpoint: { lastItemDate: new Date('2026-12-25T02:00:00Z') }
  }
  const collect = vi.fn(async () => xml)
  const { adapters } = publisherAdapters({ rbi: 'https://rbi.org.in/feed.xml' }, collect)
  const client = {
    async $transaction(work) {
      const draft = structuredClone(state)
      const tx = {
        $queryRaw: async () => [{ id: 'src' }],
        source: {
          findUniqueOrThrow: async () => draft.source,
          update: async ({ data }) => Object.assign(draft.source, data)
        },
        sourceRun: {
          findFirst: async () => draft.run?.status === 'RUNNING' ? draft.run : null,
          create: async ({ data }) => { draft.run = { ...data, id: 'run' }; return draft.run },
          update: async ({ data }) => Object.assign(draft.run, data)
        },
        article: {
          findMany: async ({ where }) => draft.records
            .filter(row => where.sourceId ? row.sourceId === where.sourceId : !row.duplicateOfId)
            .map(row => ({ ...row, articleVersion_article: draft.captures.filter(v => v.articleId === row.id).reverse() })),
          updateMany: async ({ where, data }) => {
            for (const row of draft.records) {
              if (where.duplicateOfId.in.includes(row.duplicateOfId)) Object.assign(row, data)
            }
          },
          update: async ({ where, data }) => Object.assign(draft.records.find(row => row.id === where.id), data),
          createMany: async ({ data }) => {
            draft.records.push(...data)
            return { count: data.length }
          }
        },
        articleVersion: { createMany: async ({ data }) => { draft.captures.push(...data) } },
        ingestionCursor: {
          findUnique: async () => draft.checkpoint,
          upsert: async ({ update }) => Object.assign(draft.checkpoint, update)
        }
      }
      const value = await work(tx)
      state = draft
      return value
    }
  }
  const services = createServices(client, { adapters, now: () => new Date(Date.now() + state.captures.length * 60000) })
  return { services, collect, data: () => state }
}

it('commits the first version, counters and high-water mark together with metadata-only retention', async () => {
  const { services, data } = setup(feed(item + item))
  const result = await services.collection.run('src')
  expect(result).toMatchObject({ status: 'COMPLETED', discovered: 2, inserted: 1, duplicates: 1, failed: 0 })
  const { records, captures, checkpoint, source } = data()
  expect(records[0]).toMatchObject({ title: 'Test', sourceRunId: 'run', description: null })
  expect(captures[0]).toMatchObject({ publisher: source.name, content: null, metadata: { description: null } })
  expect(checkpoint.lastItemDate).toEqual(new Date('2026-12-27T00:15:00Z'))
  expect(source.lastSuccessfulAt).toEqual(checkpoint.lastRunAt)
  expect(JSON.stringify(data())).not.toContain('Full body')
})

it('keeps usable entries on partial feeds without advancing progress', async () => {
  const { services, data } = setup(feed(item + '<item/>'), 'EXCERPTS_ONLY')
  const result = await services.collection.run('src')
  expect(result).toMatchObject({ status: 'PARTIAL', discovered: 2, inserted: 1, failed: 1 })
  expect(data().records[0].description).toBe('Licensed summary')
  expect(data().captures[0].content).toBeNull()
  expect(data().checkpoint.lastItemDate).toEqual(new Date('2026-12-25T02:00:00Z'))
  expect(data().source.lastSuccessfulAt).toBeUndefined()
})

it('closes malformed responses with only a safe classification', async () => {
  const { services, data } = setup('<html>Private marker</html>')
  expect(await services.collection.run('src')).toMatchObject({ status: 'FAILED' })
  expect(data().run.errorMessage).toBe('INVALID_RESPONSE')
  expect(JSON.stringify(data())).not.toContain('Private marker')
  expect(data().captures).toEqual([])
})

it('rechecks the run after fetching before persisting any article', async () => {
  const { services, collect, data } = setup(feed(item))
  collect.mockImplementationOnce(async () => {
    await services.sources.update('src', { status: 'PAUSED' })
    return feed(item)
  })
  await expect(services.collection.run('src')).rejects.toMatchObject({ code: 'STALE_RUN' })
  expect(data().run.status).toBe('CANCELLED')
  expect(data().records).toEqual([])
})

it('rejects revoked metadata before the transport runs', async () => {
  const { services, collect } = setup(feed(item), 'UNKNOWN')
  await expect(services.collection.run('src')).rejects.toMatchObject({ code: 'SOURCE_NOT_ELIGIBLE' })
  expect(collect).not.toHaveBeenCalled()
})

it('records failure after a rolled back write without exposing the underlying exception', async () => {
  const finish = vi.fn()
  const sources = {
    start: async () => ({
      context: { sourceId: 's', retention: { metadata: true } }, run: { id: 'r' },
      collect: async () => ({ articles: [], failed: 0, publisher: 'Fixture' })
    }),
    finish
  }
  const runner = collectionService({ sources, write: async () => { throw new Error('private storage message') } })
  await expect(runner.run('s')).rejects.toThrow('Collection failed')
  expect(finish).toHaveBeenCalledWith('s', 'r', { status: 'FAILED', failureCode: 'ADAPTER_FAILURE' })
})

it('persists a tracking variant once and appends a separate correction without changing earlier evidence', async () => {
  const tracked = item.replace('/notice', '/notice?utm_medium=rss')
  const { services, collect, data } = setup(feed(tracked + item))
  expect(await services.collection.run('src')).toMatchObject({ inserted: 1, duplicates: 1 })
  const before = structuredClone(data().captures[0])
  expect(before.metadata.originalUrl).toContain('utm_medium')
  expect(before.canonicalUrl).toBe('https://rbi.org.in/notice')
  collect.mockResolvedValueOnce(feed(item))
  expect(await services.collection.run('src')).toMatchObject({ inserted: 0, duplicates: 1 })
  expect(data().captures).toHaveLength(1)
  data().source.lastAttemptAt = null
  collect.mockResolvedValueOnce(feed(item.replace('Test', 'Corrected test')))
  expect(await services.collection.run('src')).toMatchObject({ inserted: 0, duplicates: 0 })
  expect(data().captures[0]).toEqual(before)
  expect(data().captures[1]).toMatchObject({ versionNumber: 2, articleId: before.articleId, title: 'Corrected test' })
  expect(data().records).toHaveLength(1)
  expect(data().run.metadata.normalization).toEqual({ revised: 1, linked: 0 })
})

it('links two syndicated entries while keeping both article rows and source snapshots', async () => {
  const headline = 'Central bank announces a new liquidity facility for small domestic lenders in January'
  const first = item.replace('Test', headline)
  const second = first.replace('/notice', '/other').replace(headline, 'Update: ' + headline)
  const { services, data } = setup(feed(first + second))
  expect(await services.collection.run('src')).toMatchObject({ inserted: 2, duplicates: 0 })
  const { records, captures, run } = data()
  expect(records[1].duplicateOfId).toBe(records[0].id)
  expect(captures[0].articleId).not.toEqual(captures[1].articleId)
  expect(captures[1].metadata.match).toEqual({ reason: 'NEAR_HEADLINE', id: records[0].id })
  expect(run.metadata.normalization.linked).toBe(1)
})
