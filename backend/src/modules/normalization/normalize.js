import { createHash } from 'node:crypto'

const tracking = /^(?:utm_[a-z0-9_]+|fbclid|gclid|dclid|msclkid|mc_cid|mc_eid)$/i
const signed = /^(?:signature|sig|token|expires|x-amz-.+|x-goog-.+)$/i

// Retain the exact encoding, order and multiplicity of parameters that identify a resource.
export function canonicalUrl(value) {
  const url = new URL(value)
  if (url.protocol !== 'https:' || url.username || url.password || url.port) throw new Error('Invalid publisher link')
  if (url.hash && !url.hash.startsWith('#/') && !url.hash.startsWith('#!')) url.hash = ''
  if (![...url.searchParams.keys()].some(key => signed.test(key))) {
    const keep = url.search.slice(1).split('&').filter(pair => {
      const name = pair.split('=', 1)[0]
      return !tracking.test(name)
    })
    url.search = keep.join('&')
  }
  return url.href
}

function text(value) {
  return value.normalize('NFKC').replace(/[\u200b\u2060\ufeff]/gu, '').replace(/\s+/gu, ' ').trim()
}

export function normalizeTitle(title) {
  return text(title).toLowerCase().replace(/[‘’]/gu, "'").replace(/[“”]/gu, '"')
    .replace(/[‐‑–—]/gu, '-').replace(/(?<!\d)[,:]|[,:](?!\d)|[;!"“”]/gu, ' ')
    .replace(/\s+/gu, ' ').trim()
}

function digest(value) {
  return createHash('sha256').update(value).digest('hex')
}

export function bodyFingerprint(content) {
  const normalized = content && content.normalize('NFC').replace(/\s+/gu, ' ').trim()
  return normalized ? digest(normalized) : null
}

export function captureKey(row, publisher) {
  return digest(JSON.stringify([
    publisher, row.title.normalize('NFC').replace(/\s+/gu, ' ').trim(), row.author, row.publishedAt?.toISOString() ?? null,
    row.description, row.contentHash, row.externalId
  ]))
}

export function normalizeBatch(rows, publisher) {
  const byUrl = new Map()
  for (const row of rows) {
    const url = canonicalUrl(row.originalUrl)
    // Feeds often repeat an older entry below a correction. First entry wins within this response.
    if (byUrl.has(url)) continue
    const normalized = {
      ...row, canonicalUrl: url, normalizedTitle: normalizeTitle(row.title) || text(row.title),
      contentHash: bodyFingerprint(row.content)
    }
    byUrl.set(url, { ...normalized, captureKey: captureKey(normalized, publisher) })
  }
  return [...byUrl.values()]
}
