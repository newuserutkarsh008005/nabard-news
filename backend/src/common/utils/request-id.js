import { randomUUID } from 'node:crypto'

export function safeId(value, fallback = randomUUID) {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{1,96}$/.test(value) ? value : fallback()
}

export function attachIds(request, reply) {
  request.correlationId = safeId(request.headers['x-correlation-id'], () => request.id)
  request.log = request.log.child({ correlationId: request.correlationId })
  reply.header('x-request-id', request.id).header('x-correlation-id', request.correlationId)
  reply.header('cache-control', 'no-store')
}
