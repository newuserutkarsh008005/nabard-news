import { expect, it } from 'vitest'
import { Prisma } from '@prisma/client'
import { buildApp } from '../../src/app.js'

it.each([
  ['invalid', 400, 'VALIDATION_ERROR'],
  ['missing', 404, 'NOT_FOUND'],
  ['conflict', 409, 'WRITE_CONFLICT'],
  ['unavailable', 503, 'DATABASE_UNAVAILABLE'],
  ['unknown', 500, 'INTERNAL_SERVER_ERROR']
])('maps service failure %s through the standard handler', async (scenario, status, code) => {
  const client = {
    article: {
      async findUnique() {
        if (scenario === 'missing') return null
        if (scenario === 'unknown') throw new Error('private-value')
        throw new Prisma.PrismaClientKnownRequestError('private-value', {
          code: scenario === 'conflict' ? 'P2034' : 'P2024', clientVersion: 'test'
        })
      }
    }
  }
  const app = buildApp({
    env: { NODE_ENV: 'production', DATABASE_URL: 'postgresql://localhost/test', PRIVATE_ACCESS_TOKEN: 'test-private-token-0000000000000000', LOG_LEVEL: 'fatal' },
    databaseFactory: () => ({ client, probe: async () => {}, close: async () => {} })
  })
  try {
    // Registered on this test instance only.
    app.get('/fixture', () => app.services.articles.get(scenario === 'invalid' ? '' : 'a'))
    const response = await app.inject('/fixture')
    expect(response.statusCode).toBe(status)
    expect(response.json()).toEqual({
      success: false, error: { code, message: expect.any(String), details: null },
      meta: { timestamp: expect.stringMatching(/Z$/), requestId: response.headers['x-request-id'] }
    })
    expect(response.body).not.toContain('private-value')
  } finally {
    await app.close()
  }
})
