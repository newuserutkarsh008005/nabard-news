import { setTimeout as wait } from 'node:timers/promises'

export class CollectionError extends Error {}

async function readResponse(response, max) {
  if (!response.body || Number(response.headers.get('content-length')) > max) {
    await response.body?.cancel()
    throw new CollectionError('INVALID_RESPONSE')
  }
  const chunks = []
  let size = 0
  for await (const chunk of response.body) {
    size += chunk.byteLength
    if (size > max) throw new CollectionError('INVALID_RESPONSE')
    chunks.push(chunk)
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks))
  } catch {
    throw new CollectionError('INVALID_RESPONSE')
  }
}

function matchesRobotsRule(rule, path) {
  if (!rule) return false
  const anchored = rule.endsWith('$')
  const pattern = anchored ? rule.slice(0, -1) : rule
  const escaped = pattern.replace(/[|\\{}()[\]^$+?.]/g, '\\$&').replace(/\*/g, '.*')
  return new RegExp(`^${escaped}${anchored ? '$' : ''}`).test(path)
}

// Conservatively honor matching groups. More specific Allow exceptions never override a denial.
function checkPolicy(body, url) {
  // Some publishers serve their site-level HTML fallback at /robots.txt with HTTP 200.
  // It contains no robots directives; the actual feed request remains separately checked.
  if (/^<!doctype\s+html\b/i.test(body.replace(/^\uFEFF/, '').trimStart())) return 0
  let applicable = false
  let rules = false
  let delay = 0
  let sawAgent = false
  const path = decodeURIComponent(url.pathname + url.search)
  for (const line of body.split(/[\r\n]+/)) {
    const clean = line.split('#', 1)[0].trim()
    if (!clean) continue
    const separator = clean.indexOf(':')
    if (separator <= 0) throw new CollectionError('ACCESS_DENIED')
    const field = clean.slice(0, separator).trim().toLowerCase()
    const value = clean.slice(separator + 1).trim()
    if (field === 'user-agent') {
      if (rules) applicable = false
      sawAgent = true
      rules = false
      applicable ||= value === '*' || (value.length > 0 && 'bfsiintelligence'.includes(value.toLowerCase()))
      continue
    }
    if (!['allow','disallow','crawl-delay'].includes(field)) continue
    if (!sawAgent) throw new CollectionError('ACCESS_DENIED')
    rules = true
    if (!applicable) continue
    if (field === 'crawl-delay') {
      if (!/^\d+(?:\.\d+)?$/.test(value)) throw new CollectionError('ACCESS_DENIED')
      delay = Math.max(delay, Number(value))
    }
    if (field === 'disallow' && value) {
      let decoded
      try {
        decoded = decodeURIComponent(value)
      } catch {
        throw new CollectionError('ACCESS_DENIED')
      }
      if (matchesRobotsRule(decoded, path)) throw new CollectionError('ACCESS_DENIED')
    }
  }
  if (body.trim() && !sawAgent) throw new CollectionError('ACCESS_DENIED')
  return delay
}

export function feedTransport({ request = fetch, sleep = wait, clock = Date.now } = {}) {
  const next = new Map()
  async function get(url, interval, authorize, robots = false, retry = true, redirects = 0, policy = null) {
    const delay = (next.get(url.origin) ?? 0) - clock()
    if (delay > 120000) throw new CollectionError('RATE_LIMITED')
    if (delay > 0) await sleep(delay)
    await authorize()
    next.set(url.origin, clock() + interval * 1000)
    const response = await request(url.href, {
      redirect: 'manual', credentials: 'omit', signal: AbortSignal.timeout(12000),
      headers: { 'User-Agent': 'BFSIIntelligence/1.0', Accept: robots ? 'text/plain' : 'application/rss+xml, application/atom+xml, application/xml, text/xml' }
    })
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get('location')
      await response.body?.cancel()
      if (!location || redirects >= 5) throw new CollectionError('INVALID_RESPONSE')
      let target
      try {
        target = new URL(location, url)
      } catch {
        throw new CollectionError('INVALID_RESPONSE')
      }
      if (target.protocol !== 'https:' || target.origin !== url.origin || target.username || target.password) {
        throw new CollectionError('INVALID_RESPONSE')
      }
      if (policy !== null && checkPolicy(policy, target) > interval) throw new CollectionError('RATE_LIMITED')
      return get(target, interval, authorize, robots, false, redirects + 1, policy)
    }
    if (response.status !== 200) {
      await response.body?.cancel()
      if (robots && response.status === 404) return ''
      if (retry && [502, 503, 504].includes(response.status) && !response.headers.has('retry-after')) {
        return get(url, interval, authorize, robots, false, redirects, policy)
      }
      if (response.status === 429 || response.headers.has('retry-after')) {
        const retry = response.headers.get('retry-after')
        const until = retry && /^\d+$/.test(retry) ? clock() + Number(retry) * 1000 : Date.parse(retry)
        if (Number.isFinite(until)) next.set(url.origin, Math.max(next.get(url.origin), until))
        throw new CollectionError('RATE_LIMITED')
      }
      // RFC 9309 §2.3.1.3 treats 4xx robots.txt responses as unavailable.
      // Access is still gated by the feed request below, which must return 200.
      if (robots && response.status >= 400 && response.status < 500) return ''
      if ([401, 403, 451].includes(response.status) || robots) throw new CollectionError('ACCESS_DENIED')
      throw new CollectionError('INVALID_RESPONSE')
    }
    const mime = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase()
    if (!robots && !['application/xml', 'text/xml', 'application/rss+xml', 'application/atom+xml', 'text/plain'].includes(mime)) {
      await response.body?.cancel()
      throw new CollectionError('INVALID_RESPONSE')
    }
    return readResponse(response, robots ? 512000 : 2000000)
  }

  const busy = new Set()
  return async (url, interval, authorize = async () => {}) => {
    if (busy.has(url.origin)) throw new CollectionError('RATE_LIMITED')
    busy.add(url.origin)
    try {
      const robots = await get(new URL('/robots.txt', url), interval, authorize, true)
      const delay = checkPolicy(robots, url)
      if (delay > interval) {
        next.set(url.origin, clock() + delay * 1000)
        throw new CollectionError('RATE_LIMITED')
      }
      return await get(url, interval, authorize, false, true, 0, robots)
    } catch (error) {
      if (error instanceof CollectionError || error?.code === 'STALE_RUN') throw error
      throw new CollectionError(error?.name === 'TimeoutError' ? 'TIMEOUT' : 'ADAPTER_FAILURE')
    } finally {
      busy.delete(url.origin)
    }
  }
}
