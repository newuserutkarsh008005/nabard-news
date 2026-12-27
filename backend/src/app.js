import { createServices } from './services.js'
import { createDatabase } from './database/client.js'
import Fastify, { LogController } from 'fastify'
import { readEnv } from './config/env.js'
import { loggerOptions } from './infrastructure/logger.js'
import { safeId, attachIds } from './common/utils/request-id.js'
import { frameworkErrors, registerErrors } from './plugins/error-handler.js'
import { healthRoutes } from './modules/health/health.routes.js'
import { reportRoutes } from './modules/reports/report.routes.js'
import { geminiProvider, groqProvider } from './modules/ai/providers.js'
import { emailConfiguration } from './modules/email/transport.js'
import { settingsRoutes } from './modules/settings/settings.routes.js'
import { privateGate } from './modules/reports/report.routes.js'
import { dashboardRoutes } from './modules/dashboard/dashboard.routes.js'
import { sourceRoutes } from './modules/sources/source.routes.js'
import { publisherAdapters } from './modules/collection/publishers.js'
import { readerRoutes } from './modules/reader/reader.routes.js'

export function buildApp({ env = process.env, logStream, adapters = [], databaseFactory = createDatabase } = {}) {
  const config = readEnv(env)
  const app = Fastify({
    logger: loggerOptions(config, logStream),
    frameworkErrors,
    logController: new LogController({ disableRequestLogging: true }),
    genReqId: req => safeId(req.headers['x-request-id']),
    ajv: { customOptions: { removeAdditional: false } }
  })
  const { DATABASE_URL, PRIVATE_ACCESS_TOKEN, GEMINI_API_KEY, GROQ_API_KEY, GMAIL_USER, GMAIL_APP_PASSWORD, EMAIL_PROVIDER, EMAIL_API_KEY, EMAIL_FROM, EMAIL_FROM_NAME, BREVO_SMTP_USER, BREVO_SMTP_KEY, BREVO_SENDER_EMAIL, BREVO_SENDER_NAME, REPORT_RECIPIENT, APPROVED_FEEDS, ...publicConfig } = config
  app.decorate('config', Object.freeze(publicConfig))
  app.decorate('privateAccessToken', PRIVATE_ACCESS_TOKEN ?? null)
  const database = DATABASE_URL ? databaseFactory(DATABASE_URL) : null
  app.decorate('database', database)
  const configuredAdapters = adapters.length ? adapters : publisherAdapters(APPROVED_FEEDS).adapters
  const aiProviders = [
    GEMINI_API_KEY && geminiProvider({ apiKey: GEMINI_API_KEY, model: config.GEMINI_MODEL }),
    GROQ_API_KEY && groqProvider({ apiKey: GROQ_API_KEY, model: config.GROQ_MODEL })
  ].filter(Boolean)
  const email = emailConfiguration(config)
  app.decorate('services', database?.client ? createServices(database.client, { adapters: configuredAdapters, aiProviders, emailTransport: email.transport, emailSender: email.sender, reportRecipient: REPORT_RECIPIENT }) : null)
  if (database) app.addHook('onClose', async () => database.close())
  registerErrors(app)
  app.decorateRequest('correlationId', null)
  app.addHook('onRequest', async (request, reply) => attachIds(request, reply))
  app.addHook('onResponse', async (request, reply) => {
    request.log.info({
      method: request.method, route: request.routeOptions.url,
      statusCode: reply.statusCode, durationMs: reply.elapsedTime
    }, 'Request completed')
  })
  app.register(healthRoutes, { prefix: '/api/v1/health', environment: config.NODE_ENV })
  if (database?.client) {
    app.register(readerRoutes)
    app.register(reportRoutes, { privateAccessToken: PRIVATE_ACCESS_TOKEN })
    app.register(settingsRoutes, { preHandler: privateGate(PRIVATE_ACCESS_TOKEN) })
    app.register(dashboardRoutes, { preHandler: privateGate(PRIVATE_ACCESS_TOKEN) })
    app.register(sourceRoutes, { preHandler: privateGate(PRIVATE_ACCESS_TOKEN) })
  }
  return app
}
