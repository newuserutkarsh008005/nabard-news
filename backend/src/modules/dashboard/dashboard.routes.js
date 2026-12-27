import { z } from 'zod'
import { successResponse } from '../../common/schemas/response.js'
import { parseInput } from '../../common/errors/domain-error.js'

const output = successResponse(z.record(z.string(), z.unknown()))
const querySchema = z.strictObject({ limit: z.string().regex(/^\d{1,3}$/u).transform(Number).pipe(z.int().min(1).max(100)).optional(), status: z.string().optional(), authority: z.string().optional(), subject: z.string().optional() })
const query = request => parseInput(querySchema, request.query ?? {})
const articleQuery = z.strictObject({
  limit: z.string().regex(/^[1-9]\d{0,2}$/u).transform(Number).pipe(z.int().min(1).max(100)).optional(), cursor: z.string().max(1024).optional(),
  q: z.string().trim().min(1).max(200).optional(), sourceId: z.string().trim().min(1).optional(), categoryId: z.string().trim().min(1).optional(),
  status: z.enum(['DISCOVERED','EXTRACTED','NORMALIZED','PROCESSING','PROCESSED','REJECTED','FAILED']).optional(),
  isRelevant: z.enum(['true','false']).transform(value => value === 'true').optional(),
  isDuplicate: z.enum(['true','false']).transform(value => value === 'true').optional(), from: z.iso.date().optional(), to: z.iso.date().optional()
})

export async function dashboardRoutes(app, { preHandler }) {
  app.get('/api/v1/articles', { preHandler }, async request => output(request, { ...(await app.services.articles.list(parseInput(articleQuery, request.query ?? {}))) }))
  app.get('/api/v1/articles/:id', { preHandler }, async request => output(request, { article: await app.services.articles.get(request.params.id) }))
  app.get('/api/v1/developments', { preHandler }, async request => output(request, { developments: await app.services.dashboard.developments(query(request)) }))
  app.get('/api/v1/developments/:id', { preHandler }, async request => output(request, { development: await app.services.dashboard.development(request.params.id) }))
  app.get('/api/v1/regulations', { preHandler }, async request => output(request, { regulations: await app.services.dashboard.regulations(query(request)) }))
  app.post('/api/v1/regulations', { preHandler }, async request => output(request, { regulation: await app.services.regulations.create(request.body) }))
  app.post('/api/v1/regulations/:id/status', { preHandler }, async request => output(request, { regulation: await app.services.regulations.transition({ ...request.body, id: request.params.id }) }))
  app.get('/api/v1/facts', { preHandler }, async request => output(request, { facts: await app.services.dashboard.facts(query(request)) }))
  app.post('/api/v1/facts/:id/evidence', { preHandler }, async request => output(request, { evidence: await app.services.facts.addEvidence({ ...request.body, factId: request.params.id }) }))
  app.post('/api/v1/facts/:id/approve', { preHandler }, async request => output(request, { fact: await app.services.facts.approve({ ...request.body, factId: request.params.id }) }))
  app.post('/api/v1/facts/:id/review', { preHandler }, async request => output(request, { fact: await app.services.facts.review({ ...request.body, factId: request.params.id }) }))
  app.get('/api/v1/jobs', { preHandler }, async request => output(request, { jobs: await app.services.dashboard.jobs(query(request).limit ?? 30) }))
}
