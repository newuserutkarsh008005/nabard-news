import { expect, it, afterEach } from 'vitest'
import { Writable } from 'node:stream'
import { buildApp } from '../../src/app.js'
import * as errors from '../../src/common/errors/api-error.js'

let app
let logs
function setup(environment = 'test') {
  logs = ''
  app = buildApp({
    env: { NODE_ENV: environment, DATABASE_URL: 'postgresql://localhost/test', ...(environment === 'production' ? { PRIVATE_ACCESS_TOKEN: 'test-private-token-0000000000000000' } : {}) },
    databaseFactory: () => ({ probe: async () => {}, close: async () => {} }),
    logStream: new Writable({ write(chunk, encoding, done) { logs += chunk.toString(); done() } })
  })
  return app
}

afterEach(async () => {
  await app?.close()
  app = undefined
})

it('initializes without listening', async () => {
  await setup().ready()
  expect(app.server.listening).toBe(false)
  expect(() => buildApp({ env: { PORT: 'bad' } })).toThrow(/PORT/)
})

it.each([
  ['', { name: 'bfsi-intelligence', version: '1.0.0', environment: 'test', timestamp: expect.any(String) }],
  ['/ready', { applicationReady: true, dependencies: { status: 'ready' } }],
  ['/live', { alive: true }]
])('health%s', async (suffix, data) => {
  const response = await setup().inject('/api/v1/health' + suffix)
  expect(response.statusCode).toBe(200)
  expect(response.json()).toEqual({ success: true, data, meta: {
    requestId: response.headers['x-request-id'], timestamp: expect.stringMatching(/Z$/)
  } })
  expect(response.headers['x-correlation-id']).toBe(response.json().meta.requestId)
})

it.each(['/api/v1/health', '/bad%ZZ', '/missing'])('propagates independent identifiers for %s', async url => {
  const response = await setup().inject({ url, headers: {
    'x-request-id': 'abc-1', 'x-correlation-id': 'group_2'
  } })
  expect(response.json().meta.requestId).toBe('abc-1')
  expect(response.headers['x-request-id']).toBe('abc-1')
  expect(response.headers['x-correlation-id']).toBe('group_2')
})

it.each([
  ['/bad%ZZ', 400, 'VALIDATION_ERROR'], ['/missing', 404, 'NOT_FOUND'], ...['', '/ready', '/live'].map(suffix => ['/api/v1/health' + suffix + '?extra=value', 400, 'VALIDATION_ERROR'])
])('wraps %s', async (url, status, code) => {
  const response = await setup().inject({ url, headers: { 'x-request-id': 'bad value' } })
  expect(response.statusCode).toBe(status)
  expect(response.headers['x-request-id']).toMatch(/^[a-f0-9-]{36}$/)
  expect(response.json()).toEqual({ success: false,
    error: { code, message: expect.any(String), details: null },
    meta: { requestId: response.headers['x-request-id'], timestamp: expect.stringMatching(/Z$/) }
  })
})

it.each([[errors.UnauthorizedError,401], [errors.ForbiddenError,403], [errors.ConflictError,409],
  [errors.RateLimitError,429], [errors.InternalServerError,500], [errors.ValidationError,400]])('maps %s', async (Failure, status) => {
  setup().get('/failure', () => { throw new Failure() })
  const response = await app.inject('/failure')
  expect(response.statusCode).toBe(status)
  expect(response.json().error.code).toBe(new Failure().code)
})

it('sanitizes production exceptions and traces failures', async () => {
  setup('production').get('/failure', () => { throw new Error('/private/secret-marker') })
  const response = await app.inject({ url: '/failure?key=secret-marker',
    headers: { authorization: 'secret-marker', cookie: 'secret-marker', 'x-request-id': 'trace1' } })
  expect(response.statusCode).toBe(500)
  expect(response.json().error).toEqual({ code: 'INTERNAL_SERVER_ERROR', message: 'Internal server error', details: null })
  expect(response.body + logs).not.toContain('secret-marker')
  expect(logs.trim().split('\n').map(line => JSON.parse(line))).toContainEqual(
    expect.objectContaining({ level: 50, reqId: 'trace1', correlationId: 'trace1' }))
})

it('serves production probes and closes without a listener', async () => {
  setup('production')
  for (const suffix of ['', '/ready', '/live']) {
    const response = await app.inject('/api/v1/health' + suffix)
    expect(response.statusCode).toBe(200)
    expect(response.json().success).toBe(true)
  }
  await app.close()
  expect(app.server.listening).toBe(false)
})
