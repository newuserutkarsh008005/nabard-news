import { normalizeBatch } from '../../src/modules/normalization/normalize.js'
import { expect, it, vi } from 'vitest'
import { readFeed, plainText } from '../../src/modules/collection/feed.js'
import { extractEntry, publicationTime } from '../../src/modules/collection/extract.js'
import { publisherAdapters } from '../../src/modules/collection/publishers.js'
import { feedTransport } from '../../src/modules/collection/transport.js'
import { retentionPolicy } from '../../src/modules/sources/adapter-registry.js'
import { collectionRepository } from '../../src/modules/collection/collection.repository.js'

const endpoint = 'https://rbi.org.in/test.xml'
const hosts = new Set(['rbi.org.in'])
const context = { baseUrl: 'https://rbi.org.in/', requestIntervalSec: 2, retention: retentionPolicy('FULL_CONTENT_ALLOWED') }
const item = `<item><title><![CDATA[<b>Fixture</b> &amp; title]]></title>
  <link>https://rbi.org.in/notice?id=11&amp;lang=en</link><guid>stable</guid>
  <dc:creator>A. Author</dc:creator><pubDate>Sun, 27 Dec 2026 07:15:00 IST</pubDate>
  <description><![CDATA[<p>Summary</p><style>private</style>]]></description>
  <content:encoded><![CDATA[<article><p>First.</p><script>private</script><p>Second.</p></article>]]></content:encoded></item>`
const rss = entries => '<rss version="2.0"><channel>' + entries + '</channel></rss>'

it('extracts RSS content with provenance and an explicit local timestamp', () => {
  const [entry] = readFeed(rss(item))
  expect(extractEntry(entry, context, hosts)).toEqual({
    title: 'Fixture & title', externalId: 'stable', author: 'A. Author',
    canonicalUrl: 'https://rbi.org.in/notice?id=11&lang=en', originalUrl: 'https://rbi.org.in/notice?id=11&lang=en',
    description: 'Summary', content: 'First. Second.', publishedAt: new Date('2026-12-27T01:45:00Z')
  })
})

it('selects the alternate Atom link and preserves unknown dates', () => {
  const [entry] = readFeed(`<feed xmlns="http://www.w3.org/2005/Atom"><entry>
    <title>Test</title><link rel="self" href="https://outside.invalid"/><link href="/release"/>
    <author><name>Publisher</name></author><updated>2026-12-27T09:00:00Z</updated></entry></feed>`)
  expect(extractEntry(entry, context, hosts)).toMatchObject({
    canonicalUrl: 'https://rbi.org.in/release', author: 'Publisher', publishedAt: null
  })
})

it.each(['2026-02-30T03:15:00Z', '2026-12-25', '2026-12-25T11:00:00','bad', undefined])('keeps ambiguous or invalid dates unknown %s', date => {
  expect(publicationTime(date)).toBeNull()
})

it('normalizes offset times and omits hidden HTML', () => {
  expect(publicationTime('2026-12-27T02:00:00+05:30')).toEqual(new Date('2026-12-26T20:30:00Z'))
  expect(publicationTime('27 Dec 2026 04:01 GMT')).toEqual(new Date('2026-12-27T04:01:00Z'))
  expect(plainText('<aside>ad</aside><p hidden>hidden</p><p>Allowed</p>')).toBe('Allowed')
})

it.each(['<html/>','<rss/>','<rss><channel>', '<!DOCTYPE rss><rss><channel/></rss>',
  rss('<item/>'.repeat(501)), rss('<a>'.repeat(60) + '</a>'.repeat(60)), 'x'.repeat(2000001)
].map((value, i) => [i, value]))('rejects malformed and oversized payload %i', (_, value) => {
  expect(() => readFeed(value)).toThrow()
})

it.each(['http://rbi.org.in/a','https://rbi.org.in.evil.invalid/a','https://admin@rbi.org.in/a',
  'javascript:alert(1)','https://rbi.org.in:444/a','//malicious.invalid/path',''])('rejects unsafe citation %s', link => {
  expect(() => extractEntry({ title: 'Fixture', link }, context, hosts)).toThrow()
})

it.each([
  ['rbi', 'rbi.org.in', 'OFFICIAL'], ['pib', 'pib.gov.in', 'OFFICIAL'],
  ['financial-express', 'financialexpress.com', 'NEWS'], ['business-standard', 'business-standard.com', 'NEWS'],
  ['businessline', 'thehindubusinessline.com', 'NEWS']
])('binds %s to its own reviewed feed and isolates invalid entries', async (slug, domain, type) => {
  const transport = vi.fn().mockResolvedValue(rss(item.replaceAll('rbi.org.in', domain) + '<item/>'))
  const baseUrl = 'https://' + domain + '/'
  const { adapters, registrations } = publisherAdapters({ [slug]: baseUrl + 'feed.xml?lang=en' }, transport)
  expect(registrations[0]).toMatchObject({ type, slug, baseUrl, adapterKey: slug })
  const result = await adapters[0].collect({ ...context, baseUrl, retention: retentionPolicy('METADATA_ONLY') })
  expect(result.failed).toBe(1)
  expect(result.articles[0]).toMatchObject({ description: null, content: null })
  expect(transport).toHaveBeenCalledTimes(1)
})

it('rejects unexpected hosts and unapproved collection before I/O', async () => {
  const transport = vi.fn()
  expect(() => publisherAdapters({ rbi: 'https://rbi.org.in.evil.invalid/feed' })).toThrow()
  expect(() => publisherAdapters({ unknown: endpoint })).toThrow()
  const [adapter] = publisherAdapters({ rbi: endpoint }, transport).adapters
  await expect(adapter.collect({ ...context, retention: retentionPolicy('UNKNOWN') })).rejects.toThrow('ACCESS_DENIED')
  expect(transport).not.toHaveBeenCalled()
})

it('uses PIB’s canonical www host to avoid its same-publisher redirect', async () => {
  const transport = vi.fn().mockResolvedValue(rss(item.replaceAll('rbi.org.in', 'www.pib.gov.in')))
  const endpoint = 'https://pib.gov.in/RssMain.aspx?ModId=6&Lang=1&Regid=17'
  const [adapter] = publisherAdapters({ pib: endpoint }, transport).adapters
  await adapter.collect({ ...context, baseUrl: 'https://pib.gov.in/', retention: retentionPolicy('METADATA_ONLY') })
  expect(transport.mock.calls[0][0].href).toBe('https://www.pib.gov.in/RssMain.aspx?ModId=6&Lang=1&Regid=17')
})

function transportFixture(robots, response) {
  let time = 0
  const request = vi.fn().mockResolvedValueOnce(new Response(robots)).mockResolvedValueOnce(response)
  const sleep = vi.fn(async ms => { time += ms })
  return { request, sleep, collect: feedTransport({ request, sleep, clock: () => time }) }
}

it('checks robots first, spaces requests and refuses redirects', async () => {
  const { collect, request, sleep } = transportFixture('User-agent: *\nDisallow: /other', new Response(rss(item), {
    headers: { 'content-type': 'application/rss+xml;charset=UTF-8' }
  }))
  expect(await collect(new URL(endpoint), 2)).toBe(rss(item))
  expect(request.mock.calls.map(call => call[0])).toEqual(['https://rbi.org.in/robots.txt', endpoint])
  expect(request.mock.calls[1][1]).toMatchObject({ redirect: 'error', credentials: 'omit' })
  expect(sleep).toHaveBeenCalledWith(2000)
})

it('does not treat unrelated wildcard disallows as a ban on every feed path', async () => {
  const policy = [
    'User-agent: *',
    'Disallow: */analysis-logger/*',
    'Disallow: */More*',
    'Disallow: */fragment*',
    'Disallow: */?page=*&*'
  ].join('\n')
  const response = new Response(rss(item), { headers: { 'content-type': 'application/rss+xml' } })
  const { collect, request } = transportFixture(policy, response)
  expect(await collect(new URL('https://www.thehindubusinessline.com/feeder/default.rss'), 60)).toBe(rss(item))
  expect(request).toHaveBeenCalledTimes(2)
})

it.each(['User-agent: *\nDisallow: /', 'User-agent: BFSIIntelligence\nDisallow: /*.xml',
  'User-agent: *\nCrawl-delay: 45', '<html>Forbidden</html>'
])('fails closed on publisher restrictions %s', async policy => {
  const { collect, request } = transportFixture(policy, new Response('unused'))
  await expect(collect(new URL(endpoint), 2)).rejects.toThrow()
  expect(request).toHaveBeenCalledTimes(1)
})

it.each([[403,'ACCESS_DENIED'], [429,'RATE_LIMITED'], [500,'INVALID_RESPONSE'], [200,'INVALID_RESPONSE']])('classifies HTTP %i safely', async (status, code) => {
  const { collect } = transportFixture('User-agent: *', new Response('private value', { status, headers: { 'content-type': 'text/html' } }))
  await expect(collect(new URL(endpoint), 2)).rejects.toThrow(code)
})

it('rejects oversized decompressed payloads even without a length header', async () => {
  const { collect } = transportFixture('User-agent: *', new Response('a'.repeat(2000001)))
  await expect(collect(new URL(endpoint), 2)).rejects.toThrow('INVALID_RESPONSE')
})

it('captures only newly inserted article versions with their publisher and run', async () => {
  const row = extractEntry(readFeed(rss(item))[0], context, hosts)
  const createMany = vi.fn()
  const captures = vi.fn()
  const repo = collectionRepository({
    $queryRaw: async () => [],
    article: { findMany: async () => [], createMany },
    articleVersion: { createMany: captures }
  })
  const entries = normalizeBatch([row,row], 'Fixture')
  expect(await repo.insertBatch('s','r','Fixture',entries)).toEqual({ inserted: 1, revised: 0, linked: 0 })
  const [data] = createMany.mock.calls[0][0].data
  expect(data).not.toHaveProperty('content')
  expect(data).toMatchObject({ sourceId: 's', sourceRunId: 'r', status: 'NORMALIZED' })
  expect(captures.mock.calls[0][0].data[0]).toMatchObject({
    articleId: data.id, versionNumber: 1, publisher: 'Fixture', content: row.content
  })
})

it('rechecks the active run before a second request after a pause', async () => {
  const { collect, request } = transportFixture('User-agent: *', new Response(rss(item)))
  const authorize = vi.fn().mockResolvedValueOnce().mockRejectedValueOnce(Object.assign(new Error('Cancelled'), { code: 'STALE_RUN' }))
  await expect(collect(new URL(endpoint), 1, authorize)).rejects.toMatchObject({ code: 'STALE_RUN' })
  expect(request).toHaveBeenCalledTimes(1)
})

it('retries a transient HTTP response once with spacing', async () => {
  const { collect, request, sleep } = transportFixture('User-agent: *', new Response('', { status: 503 }))
  request.mockResolvedValueOnce(new Response(rss(item)))
  expect(await collect(new URL(endpoint), 1)).toBe(rss(item))
  expect(request).toHaveBeenCalledTimes(3)
  expect(sleep).toHaveBeenCalledTimes(2)
})

it('removes active nested XML content and caps permitted excerpts', () => {
  const [record] = readFeed(rss('<item><title>Visible<script>hidden</script></title><link>/a</link><description>' + 'x'.repeat(800) + '</description></item>'))
  const value = extractEntry(record, { ...context, retention: retentionPolicy('EXCERPTS_ONLY') }, hosts)
  expect(value.title).toBe('Visible')
  expect(value.description).toHaveLength(240)
  expect(value.content).toBeNull()
})

it('does not convert opaque IDs into made-up citation paths', () => {
  expect(() => extractEntry({ guid: '123456', title: 'Test' }, context, hosts)).toThrow()
})

it('binds approval to an exact feed path, including its query parameters', () => {
  const { adapters, registrations } = publisherAdapters({ rbi: endpoint + '?section=1' })
  expect(adapters[0].config.safeParse(registrations[0].config).success).toBe(true)
  expect(adapters[0].config.safeParse({ feedPath: '/test.xml?section=2' }).success).toBe(false)
})
