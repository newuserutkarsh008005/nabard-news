import { spawnSync } from 'node:child_process'
import { expect, it } from 'vitest'

it('loads the factory in native Node ESM and fails closed on invalid startup', () => {
  const result = spawnSync(process.execPath, ['src/server.js'], {
    env: { NODE_ENV: 'production', PORT: 'secret-marker' }, encoding: 'utf8', timeout: 3000
  })
  expect(result.status).toBe(1)
  expect(JSON.parse(result.stderr)).toEqual({ level: 'error', message: 'Invalid configuration fields: PORT' })
})
