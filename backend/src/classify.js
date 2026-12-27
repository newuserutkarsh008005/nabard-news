import { readEnv } from './config/env.js'
import { createDatabase } from './database/client.js'
import { createServices } from './services.js'
import { DomainError } from './common/errors/domain-error.js'

async function main() {
  const [command, value, extra] = process.argv.slice(2)
  const { DATABASE_URL } = readEnv()
  if (!DATABASE_URL || extra || !['pending', 'article', 'history'].includes(command)
    || (command !== 'pending' && !value) || (command === 'pending' && value !== undefined && !/^[1-9]\d{0,2}$/.test(value))) {
    throw new DomainError('INVALID_INPUT')
  }
  const database = createDatabase(DATABASE_URL)
  try {
    const { classification } = createServices(database.client)
    if (command === 'article') return await classification.classify(value)
    if (command === 'history') return await classification.history(value)
    const result = await classification.pending(value === undefined ? 25 : Number(value))
    if (result.failed.length) process.exitCode = 1
    return result
  } finally {
    await database.close()
  }
}

main().then(result => console.log(JSON.stringify(result))).catch(error => {
  console.error(JSON.stringify({ code: error instanceof DomainError ? error.code : 'CLASSIFICATION_FAILED' }))
  process.exitCode = 1
})
