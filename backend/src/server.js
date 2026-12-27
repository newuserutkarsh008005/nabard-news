import { buildApp } from './app.js'

async function start() {
  const app = buildApp()
  const config = app.config
  await app.listen({ host: config.HOST, port: config.PORT })
  let closing = false
  async function shutdown(signal) {
    if (closing) return
    closing = true
    app.log.info({ signal }, 'Shutting down')
    try {
      await app.close()
    } catch {
      app.log.error('Shutdown failed')
      process.exitCode = 1
    }
  }
  process.once('SIGTERM', shutdown)
  process.once('SIGINT', shutdown)
}

start().catch(error => {
  const message = error.message?.startsWith('Invalid configuration fields:') ? error.message : 'Startup failed'
  console.error(JSON.stringify({ level: 'error', message }))
  process.exitCode = 1
})
