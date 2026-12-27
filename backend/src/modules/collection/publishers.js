import { z } from 'zod'
import { readFeed } from './feed.js'
import { extractEntry } from './extract.js'
import { CollectionError, feedTransport } from './transport.js'

const publishers = {
  rbi: { name: 'Reserve Bank of India', domain: 'rbi.org.in', type: 'OFFICIAL' },
  pib: { name: 'Press Information Bureau', domain: 'pib.gov.in', type: 'OFFICIAL' },
  'financial-express': { name: 'Financial Express', domain: 'financialexpress.com', type: 'NEWS' },
  'business-standard': { name: 'Business Standard', domain: 'business-standard.com', type: 'NEWS' },
  businessline: { name: 'The Hindu BusinessLine', domain: 'thehindubusinessline.com', type: 'NEWS' }
}

// Exact operator-reviewed endpoints live in trusted process configuration, never in a request.
export function publisherAdapters(approvedFeeds, transport = feedTransport()) {
  const definitions = []
  const registrations = []
  for (const [slug, address] of Object.entries(approvedFeeds)) {
    if (!Object.hasOwn(publishers, slug)) throw new TypeError('Unknown publisher')
    const { name, domain, type } = publishers[slug]
    const hosts = new Set([domain, 'www.' + domain])
    const url = new URL(address)
    if (url.protocol !== 'https:' || !hosts.has(url.hostname) || url.port || url.username || url.password || url.hash) {
      throw new TypeError('Invalid publisher endpoint')
    }
    const baseUrl = url.origin + '/'
    const baseUrls = slug === 'pib'
      ? ['https://pib.gov.in/', 'https://www.pib.gov.in/']
      : [baseUrl]
    const feedPath = url.pathname + url.search
    const feedPathSchema = slug === 'pib' && url.pathname === '/RssMain.aspx'
      && url.searchParams.get('ModId') === '6' && url.searchParams.get('Lang') === '1'
      && url.searchParams.get('Regid') === '3'
      ? z.union([z.literal(feedPath), z.literal('/RssMain.aspx?ModId=6&Lang=1&Regid=17')])
      : z.literal(feedPath)
    definitions.push({
      key: slug, type, baseUrls, config: z.strictObject({ feedPath: feedPathSchema }),
      async collect(context, authorize) {
        if (!context.retention.metadata || !baseUrls.includes(context.baseUrl)) throw new CollectionError('ACCESS_DENIED')
        const requestUrl = new URL(url.href)
        // PIB's published RSS URL redirects to its canonical www host; use it directly.
        if (slug === 'pib' && requestUrl.hostname === 'pib.gov.in') requestUrl.hostname = 'www.pib.gov.in'
        const xml = await transport(requestUrl, context.requestIntervalSec, authorize)
        let entries
        try {
          entries = readFeed(xml)
        } catch {
          throw new CollectionError('INVALID_RESPONSE')
        }
        const articles = []
        let failed = 0
        for (const entry of entries) {
          try {
            articles.push(extractEntry(entry, context, hosts))
          } catch {
            failed++
          }
        }
        return { publisher: name, articles, failed }
      }
    })
    registrations.push({ name, slug, type, adapterKey: slug, baseUrl, config: { feedPath } })
  }
  return { adapters: definitions, registrations }
}
