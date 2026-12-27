import { readEnv } from './config/env.js'
import { createDatabase } from './database/client.js'
import { createServices } from './services.js'
import { publisherAdapters } from './modules/collection/publishers.js'
import { DomainError } from './common/errors/domain-error.js'

async function main() {
  const [command, key, extra] = process.argv.slice(2)
  const config = readEnv()
  if (!config.DATABASE_URL || !key || extra || !['register', 'run'].includes(command)) {
    throw new DomainError('INVALID_INPUT')
  }
  const approved = JSON.parse(process.env.APPROVED_FEEDS ?? '{}')
  const { adapters, registrations } = publisherAdapters(approved)
  if (!registrations.length) throw new DomainError('INVALID_INPUT')
  const db = createDatabase(config.DATABASE_URL)
  try {
    const services = createServices(db.client, { adapters })
    if (command === 'register') {
      const source = registrations.find(row => row.slug === key)
      if (!source) throw new DomainError('INVALID_INPUT')
      const row = await services.sources.register(source)
      return { id: row.id, status: row.status }
    }
    const source = await services.sources.getBySlug(key)
    const run = await services.collection.run(source.id)
    if (['FAILED', 'PARTIAL'].includes(run.status)) process.exitCode = 1
    const health = ['FAILED', 'PARTIAL'].includes(run.status)
      ? await services.sources.health(source.id)
      : null
    return { ...run, ...(health?.failureCode && { failureCode: health.failureCode }) }
  } finally {
    await db.close()
  }
}

main().then(result => console.log(JSON.stringify(result))).catch(error => {
  const databaseCode = typeof error?.code === 'string' ? error.code : ''
  const causeCode = /^[A-Z0-9_]{1,32}$/.test(databaseCode) ? databaseCode : undefined
  const code = error instanceof DomainError ? error.code
    : databaseCode === 'P2002' ? 'SOURCE_ALREADY_REGISTERED'
      : ['P1001', 'P1002', 'P1017'].includes(databaseCode) ? 'DATABASE_UNAVAILABLE'
        : 'COLLECTION_FAILED'
  console.error(JSON.stringify({ code, ...(! (error instanceof DomainError) && causeCode ? { causeCode } : {}) }))
  process.exitCode = 1
})
