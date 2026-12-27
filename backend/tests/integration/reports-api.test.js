import { afterEach, expect, it, vi } from 'vitest'
import { buildApp } from '../../src/app.js'

let app
afterEach(async () => { await app?.close(); app = undefined })

it('protects private report API routes and keeps the approved success envelope', async () => {
  const client = {
    $transaction: work => work(client),
    report: { findMany: vi.fn(async () => [{ id: 'report1', type: 'DAILY', reportRevision_report: [{ id: 'rev1', revisionNumber: 1, title: 'Daily' }] }]) },
    reportRevision: { findFirst: vi.fn(async () => ({ id: 'rev1', revisionNumber: 1, status: 'PUBLISHED', content: { sections: {} }, executiveSummary: 'Daily', reportArticle_reportRevision: [] })) },
    appSetting: { findMany: vi.fn(async () => []), upsert: vi.fn(async ({ create, update }) => ({ key: create.key, value: update.value })) }
  }
  const token = 'test-private-token-0000000000000000'
  app = buildApp({ env: { NODE_ENV: 'test', DATABASE_URL: 'postgresql://localhost/test', PRIVATE_ACCESS_TOKEN: token }, databaseFactory: () => ({ client, probe: async () => {}, close: async () => {} }) })
  const denied = await app.inject('/api/v1/reports')
  expect(denied.statusCode).toBe(401)
  const allowed = await app.inject({ url: '/api/v1/reports', headers: { authorization: `Bearer ${token}` } })
  expect(allowed.statusCode).toBe(200)
  expect(allowed.json()).toEqual({ success: true, data: { reports: expect.any(Array) }, meta: { requestId: expect.any(String), timestamp: expect.stringMatching(/Z$/) } })
  const setting = await app.inject({ method: 'PUT', url: '/api/v1/settings/delivery', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, payload: { weeklyDeliveryEnabled: true } })
  expect(setting.statusCode).toBe(200)
  expect(setting.json().data).toEqual({ dailyDeliveryEnabled: false, weeklyDeliveryEnabled: false })
  app.services.email.enqueue = vi.fn(async revisionId => ({ queued: true, outboxId: `outbox-${revisionId}` }))
  app.services.email.deliver = vi.fn(async outboxId => ({ delivered: true, messageId: `message-${outboxId}` }))
  const emailDenied = await app.inject({ method: 'POST', url: '/api/v1/reports/rev1/email' })
  expect(emailDenied.statusCode).toBe(401)
  const emailSent = await app.inject({ method: 'POST', url: '/api/v1/reports/rev1/email', headers: { authorization: `Bearer ${token}` } })
  expect(emailSent.statusCode).toBe(200)
  expect(emailSent.json().data).toEqual({ email: { queued: true, outboxId: 'outbox-rev1' }, delivery: { delivered: true, messageId: 'message-outbox-rev1' } })
})
