import { z } from 'zod'
import { successResponse } from '../../common/schemas/response.js'
import { RateLimitError } from '../../common/errors/api-error.js'

const output = successResponse(z.record(z.string(), z.unknown()))
const requests = new Map()
function throttle(request, { max = 60, windowMs = 60_000 } = {}) {
  const now = Date.now()
  const key = request.ip || 'unknown'
  const record = requests.get(key)
  if (!record || record.until <= now) requests.set(key, { count: 1, until: now + windowMs })
  else if (++record.count > max) {
    throw new RateLimitError()
  }
  if (requests.size > 5000) for (const [address, item] of requests) if (item.until <= now) requests.delete(address)
}

export async function readerRoutes(app) {
  app.get('/api/v1/public/reader/feed', async request => {
    throttle(request)
    return output(request, { stories: await app.services.reader.feed(request.query?.readerId, request.query?.todayOnly === 'true') })
  })
  app.get('/api/v1/public/reader/archive', async request => {
    throttle(request)
    return output(request, { days: await app.services.reader.archive(request.query?.readerId) })
  })
  app.get('/api/v1/public/reader/stories/:id/review', async request => {
    throttle(request)
    return output(request, await app.services.reader.review(request.params.id))
  })
  app.get('/api/v1/public/reader/reports', async request => {
    throttle(request)
    const limit = request.query?.limit === undefined ? 30 : Number(request.query.limit)
    return output(request, { reports: await app.services.reader.reports.list(limit) })
  })
  app.get('/api/v1/public/reader/reports/:revisionId', async request => {
    throttle(request)
    return output(request, { report: await app.services.reader.reports.get(request.params.revisionId) })
  })
  app.get('/api/v1/public/reader/reports/:revisionId/pdf', async request => {
    throttle(request)
    const report = await app.services.reader.reports.get(request.params.revisionId)
    const pdf = await app.services.pdf.render(report)
    return output(request, { filename: `bfsi-report-rev-${report.revisionNumber}.pdf`, contentType: pdf.contentType, sha256: pdf.sha256, base64: pdf.buffer.toString('base64') })
  })
  app.post('/api/v1/public/reader/ratings', async request => {
    throttle(request, { max: 30, windowMs: 3_600_000 })
    return output(request, { rating: await app.services.reader.rate(request.body) })
  })
  app.post('/api/v1/public/reader/feedback', async request => {
    throttle(request, { max: 10, windowMs: 3_600_000 })
    return output(request, { feedback: await app.services.reader.suggest(request.body) })
  })
}
