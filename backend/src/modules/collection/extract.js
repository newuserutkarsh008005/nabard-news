import { z } from 'zod'
import { plainText } from './feed.js'

const months = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ')

// Require a time and an explicit zone. Date-only or ambiguous values stay unknown.
export function publicationTime(input) {
  if (!input) return null
  const iso = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})(:\d{2}(?:\.\d+)?)?(Z|[+-]\d{2}:?\d{2})$/i
  const rfc = /^(?:[A-Za-z]{3},? )?(\d{1,2}) ([A-Za-z]{3}) (\d{4}) (\d{2}:\d{2})(:\d{2})? (GMT|UTC|IST|[+-]\d{2}:?\d{2})$/i
  const match = iso.exec(input)
  const parts = rfc.exec(input)
  if (!match && !parts) return null
  const date = match ? match[1] : [parts[3], String(months.indexOf(parts[2].toLowerCase()) + 1).padStart(2, '0'), parts[1].padStart(2, '0')].join('-')
  const [time, seconds = ':00', zone] = match ? match.slice(2) : parts.slice(4)
  const offset = zone.toUpperCase() === 'IST' ? '+05:30' : zone.replace(/GMT|UTC|z/i, 'Z').replace(/^([+-]\d\d)(\d\d)$/, '$1:$2')
  const result = new Date(date + 'T' + time + seconds + offset)
  if (!z.iso.date().safeParse(date).success || time >= '24:00' || !Number.isFinite(+result)) return null
  return result
}

const shortText = z.string().min(1).max(1024).refine(value => !value.includes('\0'))
export const articleInput = z.strictObject({
  title: shortText, originalUrl: z.url({ protocol: /^https$/ }).max(4096), canonicalUrl: z.url({ protocol: /^https$/ }).max(4096),
  publishedAt: z.date().nullable(), author: shortText.nullable(),
  description: z.string().max(500).nullable(), content: z.string().max(250000).nullable(),
  externalId: shortText.nullable()
})

export function extractEntry(entry, context, hosts) {
  const originalUrl = entry.link || (/^https:\/\//i.test(entry.guid) ? entry.guid : null)
  if (!originalUrl || /[\s\\]/.test(originalUrl)) throw new Error('Missing or invalid article URL')
  const url = new URL(originalUrl, context.baseUrl)
  if (url.protocol !== 'https:' || url.username || url.password || url.port || !hosts.has(url.hostname)) {
    throw new Error('Unexpected publisher URL')
  }
  const { excerpts, fullContent } = context.retention
  const summary = excerpts ? plainText(entry.description || entry.summary) : ''
  const content = fullContent ? plainText(entry.encoded || entry.content) : ''
  return articleInput.parse({
    title: plainText(entry.title), originalUrl: url.href, canonicalUrl: url.href,
    externalId: entry.guid || entry.id || null,
    publishedAt: publicationTime(entry.pubdate || entry.published || entry.date),
    author: plainText(entry.creator || entry.author) || null,
    description: summary ? Array.from(summary).slice(0, 240).join('') : null,
    content: content || null
  })
}
