import pkg from '../../../package.json' with { type: 'json' }

export function health(environment) {
  return { name: pkg.name, version: pkg.version, environment, timestamp: new Date().toISOString() }
}

import { ApiError } from '../../common/errors/api-error.js'

export async function readiness(applicationReady, database) {
  if (!applicationReady) throw new ApiError(503, 'NOT_READY', 'Application unavailable')
  if (database) {
    try {
      await database.probe()
      return { applicationReady, dependencies: { status: 'ready' } }
    } catch {
      throw new ApiError(503, 'DATABASE_UNAVAILABLE', 'Dependency unavailable')
    }
  }
  return { applicationReady, dependencies: { status: 'not_configured' } }
}
