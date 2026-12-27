import { createHash } from 'node:crypto'
import { z } from 'zod'
import { DomainError, parseInput } from '../../common/errors/domain-error.js'

const id = z.string().trim().min(1)
const recipientSchema = z.string().trim().email().max(320)
const periodName = type => type === 'DAILY' ? 'Daily' : 'Weekly'

export function emailService({ write, read, transport, renderPdf, now = () => new Date(), sender, reportRecipient }) {
  return {
    async enqueue(revisionId, recipient) {
      const revisionKey = parseInput(id, revisionId)
      const to = parseInput(recipientSchema, recipient ?? reportRecipient)
      return write(async repo => {
        const revision = await repo.publishedRevision(revisionKey)
        if (!revision || revision.status !== 'PUBLISHED') throw new DomainError('REPORT_NOT_PUBLISHED')
        const keyName = revision.report.type === 'DAILY' ? 'dailyDeliveryEnabled' : 'weeklyDeliveryEnabled'
        const setting = await repo.setting(keyName)
        if (setting?.value !== true) return { queued: false, reason: 'DELIVERY_DISABLED' }
        const digest = createHash('sha256').update(`${revisionKey}\0${to.toLowerCase()}`).digest('hex')
        const idempotencyKey = `report-email:${digest}`
        const subject = `${periodName(revision.report.type)} BFSI Intelligence · ${revision.report.periodStart.toISOString().slice(0, 10)}`
        const outbox = await repo.enqueue({ reportRevisionId: revisionKey, recipient: to, subject, idempotencyKey })
        return { queued: true, outboxId: outbox.id, idempotencyKey }
      })
    },
    async deliver(outboxId) {
      if (!transport || !sender) throw new DomainError('EMAIL_TRANSPORT_NOT_CONFIGURED')
      const key = parseInput(id, outboxId)
      const claimed = await write(repo => repo.claim(key, now()))
      if (!claimed) return { delivered: false, reason: 'NOT_PENDING' }
      let pdf
      try {
        pdf = await renderPdf(claimed.outbox.reportRevision)
      } catch {
        await write(repo => repo.complete({ id: key, deliveryId: claimed.deliveryId, status: 'FAILED', at: now() }))
        return { delivered: false, reason: 'PDF_GENERATION_FAILED' }
      }
      let result
      try {
        result = await transport.sendMail({
          from: sender, to: claimed.outbox.recipient, subject: claimed.outbox.subject,
          text: `Your BFSI Intelligence report revision ${claimed.outbox.reportRevision.revisionNumber} is attached. Report reference: ${claimed.outbox.reportRevision.reportId}.`,
          attachments: [{ filename: 'bfsi-intelligence.pdf', content: pdf.buffer, contentType: pdf.contentType }]
        })
      } catch (error) {
        const status = Number.isInteger(error?.responseCode) && error.responseCode >= 400 && error.responseCode < 600 ? 'FAILED' : 'UNKNOWN'
        await write(repo => repo.complete({ id: key, deliveryId: claimed.deliveryId, status, at: now() }))
        return { delivered: false, reason: status }
      }
      await write(repo => repo.complete({ id: key, deliveryId: claimed.deliveryId, status: 'SENT', at: now(), messageId: result.messageId }))
      return { delivered: true, messageId: result.messageId ?? null }
    },
    async deliverPending(limit = 10) {
      const count = parseInput(z.int().min(1).max(100), limit)
      if (!transport || !sender) throw new DomainError('EMAIL_TRANSPORT_NOT_CONFIGURED')
      const rows = await read(repo => repo.pending(count))
      const results = []
      for (const row of rows) results.push(await this.deliver(row.id))
      return { selected: rows.length, results }
    },
    async reconcileStale(minutes = 15) {
      const threshold = parseInput(z.int().min(1).max(1440), minutes)
      const cutoff = new Date(+now() - threshold * 60000)
      const rows = await read(repo => repo.staleSending(cutoff))
      for (const row of rows) await write(repo => repo.markUnknown(row.id, now()))
      return { markedUnknown: rows.length }
    }
  }
}
