import { expect, it, vi } from 'vitest'
import { emailService } from '../../src/modules/email/email.service.js'

function setup({ enabled = true, sendMail } = {}) {
  const revision = { id: 'rev1', revisionNumber: 1, status: 'PUBLISHED', reportId: 'report1', report: { type: 'DAILY', periodStart: new Date('2026-12-26T00:00:00Z') } }
  const rows = new Map()
  const deliveries = []
  const repo = {
    publishedRevision: async () => revision,
    setting: async () => ({ value: enabled }),
    enqueue: async input => { const row = { id: 'mail1', ...input, status: 'PENDING', reportRevision: revision }; rows.set(row.id, row); return row },
    claim: async id => { const row = rows.get(id); if (!row || row.status !== 'PENDING') return null; row.status = 'SENDING'; const item = { id: `delivery${deliveries.length}`, ...row }; deliveries.push(item); return { outbox: row, deliveryId: item.id, attempt: 1 } },
    complete: async ({ id, deliveryId, status }) => { rows.get(id).status = status; deliveries.find(item => item.id === deliveryId).status = status },
    staleSending: async () => [], markUnknown: vi.fn()
  }
  const service = emailService({ write: work => work(repo), read: work => work(repo), transport: { sendMail: sendMail ?? vi.fn(async () => ({ messageId: 'smtp-1' })) }, renderPdf: async () => ({ buffer: Buffer.from('pdf'), contentType: 'application/pdf' }), sender: 'owner@example.test', now: () => new Date('2026-12-27T00:00:00Z') })
  return { service, repo, rows, deliveries }
}

it('queues a published revision idempotently and honors independent delivery setting', async () => {
  const { service } = setup()
  await expect(service.enqueue('rev1', 'owner@example.test')).resolves.toMatchObject({ queued: true, idempotencyKey: expect.stringMatching(/^report-email:/u) })
  await expect(setup({ enabled: false }).service.enqueue('rev1', 'owner@example.test')).resolves.toEqual({ queued: false, reason: 'DELIVERY_DISABLED' })
})

it('sends PDF once and persists sent state', async () => {
  const { service, rows } = setup()
  await service.enqueue('rev1', 'owner@example.test')
  await expect(service.deliver('mail1')).resolves.toMatchObject({ delivered: true, messageId: 'smtp-1' })
  expect(rows.get('mail1').status).toBe('SENT')
  await expect(service.deliver('mail1')).resolves.toEqual({ delivered: false, reason: 'NOT_PENDING' })
})

it('marks ambiguous SMTP acceptance unknown and never retries it', async () => {
  const { service, rows } = setup({ sendMail: vi.fn(async () => { throw new Error('socket closed after DATA') }) })
  await service.enqueue('rev1', 'owner@example.test')
  await expect(service.deliver('mail1')).resolves.toEqual({ delivered: false, reason: 'UNKNOWN' })
  expect(rows.get('mail1').status).toBe('UNKNOWN')
  await expect(service.deliver('mail1')).resolves.toEqual({ delivered: false, reason: 'NOT_PENDING' })
})

it('marks a definitive SMTP rejection failed', async () => {
  const { service, rows } = setup({ sendMail: vi.fn(async () => { throw Object.assign(new Error('rejected'), { responseCode: 550 }) }) })
  await service.enqueue('rev1', 'owner@example.test')
  await service.deliver('mail1')
  expect(rows.get('mail1').status).toBe('FAILED')
})
