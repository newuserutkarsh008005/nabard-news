import { z } from 'zod'
import { successResponse } from '../../common/schemas/response.js'
import { health, readiness } from './health.service.js'

const status = successResponse(z.strictObject({
  name: z.string(), version: z.string(), environment: z.string(), timestamp: z.iso.datetime()
}))
const ready = successResponse(z.strictObject({
  applicationReady: z.boolean(),
  dependencies: z.strictObject({ status: z.enum(['not_configured', 'ready']) })
}))
const live = successResponse(z.strictObject({ alive: z.literal(true) }))

export function healthController(environment, isReady, database) {
  return {
    status: request => status(request, health(environment)),
    async ready(request, reply) {
      const state = await readiness(isReady(), database)
      return reply.code(state.applicationReady ? 200 : 503).send(ready(request, state))
    },
    live: request => live(request, { alive: true })
  }
}
