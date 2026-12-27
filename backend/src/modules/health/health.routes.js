import { healthController } from './health.controller.js'

export async function healthRoutes(app, { environment }) {
  let initialized = false
  app.addHook("onReady", async () => { initialized = true })
  app.addHook("preClose", async () => { initialized = false })
  const controller = healthController(environment, () => initialized, app.database)
  const options = { schema: { querystring: { type: 'object', additionalProperties: false } } }
  app.get('/', { ...options, prefixTrailingSlash: 'no-slash' }, controller.status)
  app.get('/ready', options, controller.ready)
  app.get('/live', options, controller.live)
}
