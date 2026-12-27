import { readEnv } from './config/env.js'
import { createDatabase } from './database/client.js'
import { createServices } from './services.js'
import { publisherAdapters } from './modules/collection/publishers.js'
import { geminiProvider, groqProvider } from './modules/ai/providers.js'
import { emailConfiguration } from './modules/email/transport.js'
import { DomainError } from './common/errors/domain-error.js'

const workerTypes = new Set(['SOURCE_INGESTION', 'ARTICLE_PROCESSING', 'EVENT_CLUSTERING', 'FACT_EXTRACTION', 'FACT_VERIFICATION', 'REPORT_GENERATION', 'EMAIL_DELIVERY', 'RECOVERY', 'MAINTENANCE'])

async function main() {
  const [type, idempotencyKey, rawInput] = process.argv.slice(2)
  if (!workerTypes.has(type) || !idempotencyKey || process.argv.length > 5) throw new DomainError('INVALID_INPUT')
  const config = readEnv()
  if (!config.DATABASE_URL) throw new DomainError('DATABASE_UNAVAILABLE')
  const feeds = config.APPROVED_FEEDS
  if (!feeds || typeof feeds !== 'object' || Array.isArray(feeds)) throw new DomainError('INVALID_INPUT')
  const { adapters } = publisherAdapters(feeds)
  const aiProviders = [
    config.GEMINI_API_KEY && geminiProvider({ apiKey: config.GEMINI_API_KEY, model: config.GEMINI_MODEL }),
    config.GROQ_API_KEY && groqProvider({ apiKey: config.GROQ_API_KEY, model: config.GROQ_MODEL })
  ].filter(Boolean)
  const email = emailConfiguration(config)
  const database = createDatabase(config.DATABASE_URL)
  try {
    const services = createServices(database.client, { adapters, aiProviders, emailTransport: email.transport, emailSender: email.sender, reportRecipient: config.REPORT_RECIPIENT })
    const input = rawInput ? JSON.parse(rawInput) : {}
    const trigger = type === 'RECOVERY' ? 'RECOVERY' : process.env.GITHUB_EVENT_NAME === 'schedule' ? 'SCHEDULED' : 'MANUAL'
    const result = await services.jobs.execute({ jobType: type, idempotencyKey, input, trigger }, async jobInput => {
      if (type === 'SOURCE_INGESTION') {
        const sourceIds = await services.sources.due(jobInput.limit ?? 25)
        const runs = []
        for (const sourceId of sourceIds) runs.push(await services.collection.run(sourceId))
        return { selected: sourceIds.length, runs }
      }
      if (type === 'ARTICLE_PROCESSING') return services.classification.pending(jobInput.limit ?? 50)
      if (type === 'EVENT_CLUSTERING') {
        const clustering = await services.developments.pending(jobInput.limit ?? 50)
        const ranking = await services.ranking.pending(jobInput.limit ?? 50)
        return { clustering, ranking }
      }
      if (type === 'FACT_EXTRACTION') return services.facts.extractPending(jobInput.limit ?? 25)
      if (type === 'FACT_VERIFICATION') return services.facts.verifyPending(jobInput.limit ?? 25)
      if (type === 'REPORT_GENERATION') {
        const prepared = await services.reportCompiler.prepare(jobInput.type)
        const published = await services.reportCompiler.publish(prepared.revisionId)
        const queued = config.REPORT_RECIPIENT ? await services.email.enqueue(prepared.revisionId, config.REPORT_RECIPIENT) : { queued: false, reason: 'RECIPIENT_NOT_CONFIGURED' }
        const delivery = queued.queued ? await services.email.deliverPending() : null
        return { prepared, published: published.status, email: queued, delivery }
      }
      if (type === 'EMAIL_DELIVERY') return services.email.deliverPending(jobInput.limit ?? 10)
      if (type === 'RECOVERY') return {
        jobs: await services.jobs.recoverStale({ minutes: jobInput.jobMinutes ?? 20, limit: jobInput.limit ?? 50 }),
        email: await services.email.reconcileStale(jobInput.emailMinutes ?? 15)
      }
      return { status: 'NO_OP', type }
    })
    console.log(JSON.stringify(result))
    if (result.errorCode || result.result?.failed?.length || result.result?.runs?.some(run => ['FAILED', 'PARTIAL'].includes(run.status))) process.exitCode = 1
  } finally {
    await database.close()
  }
}

main().catch(error => {
  const causeCode = typeof error?.code === 'string' && /^[A-Z0-9_]{1,32}$/.test(error.code) ? error.code : undefined
  const causeName = typeof error?.name === 'string' && /^[A-Za-z][A-Za-z0-9]{0,47}$/.test(error.name) ? error.name : undefined
  // Config validation errors contain field names only; avoid logging arbitrary
  // database/provider error messages that could include connection details.
  const safeConfigMessage = typeof error?.message === 'string'
    && /^Invalid configuration fields: [A-Z0-9_, ]+$/.test(error.message)
    ? error.message
    : undefined
  console.error(JSON.stringify({
    code: error instanceof DomainError ? error.code : 'JOB_FAILED',
    ...(!(error instanceof DomainError) && causeCode && { causeCode }),
    ...(!(error instanceof DomainError) && causeName && { causeName }),
    ...(safeConfigMessage && { detail: safeConfigMessage })
  }))
  process.exitCode = 1
})
