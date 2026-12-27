import { z } from 'zod'
import { successResponse } from '../../common/schemas/response.js'
import { parseInput } from '../../common/errors/domain-error.js'
import { listQuery } from './source.schemas.js'

const output = successResponse(z.record(z.string(), z.unknown()))

export async function sourceRoutes(app, { preHandler }) {
  app.get('/api/v1/sources', { preHandler }, async request => output(request, await app.services.sources.list(parseInput(listQuery, request.query ?? {}))))
  app.post('/api/v1/sources', { preHandler }, async request => output(request, { source: await app.services.sources.register(request.body) }))
  app.get('/api/v1/sources/:id', { preHandler }, async request => output(request, { source: await app.services.sources.get(request.params.id) }))
  app.patch('/api/v1/sources/:id', { preHandler }, async request => output(request, { source: await app.services.sources.update(request.params.id, request.body) }))
  app.put('/api/v1/sources/:id/permission', { preHandler }, async request => output(request, { source: await app.services.sources.setPermission(request.params.id, request.body?.permission) }))
  app.put('/api/v1/sources/:id/config', { preHandler }, async request => output(request, { source: await app.services.sources.configure(request.params.id, request.body) }))
  app.get('/api/v1/sources/:id/runs', { preHandler }, async request => output(request, await app.services.sources.runs(request.params.id, request.query ?? {})))
  app.get('/api/v1/sources/:id/health', { preHandler }, async request => output(request, { source: await app.services.sources.health(request.params.id) }))
}
