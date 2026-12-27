import { timingSafeEqual, createHash } from 'node:crypto'
import { z } from 'zod'
import { successResponse } from '../../common/schemas/response.js'
import { UnauthorizedError } from '../../common/errors/api-error.js'
import { parseInput } from '../../common/errors/domain-error.js'

export function privateGate(token) {
  return async request => {
    const supplied = request.headers.authorization?.match(/^Bearer ([\x21-\x7e]+)$/u)?.[1] ?? ''
    if (!token || !supplied) throw new UnauthorizedError()
    const expectedHash = createHash('sha256').update(token).digest()
    const suppliedHash = createHash('sha256').update(supplied).digest()
    const matches = timingSafeEqual(expectedHash, suppliedHash)
    if (Buffer.byteLength(supplied) !== Buffer.byteLength(token) || !matches) throw new UnauthorizedError()
  }
}

const data = z.record(z.string(), z.unknown())
const success = successResponse(data)

export async function reportRoutes(app, { privateAccessToken }) {
  const before = privateGate(privateAccessToken)
  app.get('/api/v1/reports', { preHandler: before }, async (request, reply) => {
    const limit = request.query?.limit === undefined ? 30 : Number(request.query.limit)
    return reply.send(success(request, { reports: await app.services.reportRead.list(limit) }))
  })
  app.get('/api/v1/reports/:revisionId', { preHandler: before }, async (request, reply) => {
    return reply.send(success(request, { report: await app.services.reportRead.get(request.params.revisionId) }))
  })
  app.get('/api/v1/reports/:revisionId/pdf', { preHandler: before }, async (request, reply) => {
    const report = await app.services.reportRead.get(request.params.revisionId)
    const pdf = await app.services.pdf.render(report)
    return reply.send(success(request, { filename: `bfsi-report-rev-${report.revisionNumber}.pdf`, contentType: pdf.contentType, sha256: pdf.sha256, base64: pdf.buffer.toString('base64') }))
  })
  app.post('/api/v1/reports/prepare/:type', { preHandler: before }, async (request, reply) => {
    const type = parseInput(z.enum(['DAILY', 'WEEKLY']), request.params.type)
    return reply.code(202).send(success(request, await app.services.reportCompiler.prepare(type)))
  })
  app.post('/api/v1/reports/publish/:revisionId', { preHandler: before }, async (request, reply) => {
    return reply.send(success(request, { report: await app.services.reportCompiler.publish(request.params.revisionId) }))
  })
  app.post('/api/v1/reports/:revisionId/email', { preHandler: before }, async request => {
    const queued = await app.services.email.enqueue(request.params.revisionId)
    if (!queued.queued) return success(request, { email: queued })
    const delivery = await app.services.email.deliver(queued.outboxId)
    return success(request, { email: queued, delivery })
  })
}
