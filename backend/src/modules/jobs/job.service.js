import { z } from 'zod'
import { DomainError, parseInput } from '../../common/errors/domain-error.js'

function safeCause(error) {
  const causeCode = typeof error?.code === 'string' && /^[A-Z0-9_]{1,32}$/.test(error.code) ? error.code : undefined
  const causeName = typeof error?.name === 'string' && /^[A-Za-z][A-Za-z0-9]{0,47}$/.test(error.name) ? error.name : undefined
  return { ...(causeCode && { causeCode }), ...(causeName && { causeName }) }
}

const inputSchema = z.strictObject({
  jobType: z.enum(['SOURCE_INGESTION', 'ARTICLE_PROCESSING', 'EVENT_CLUSTERING', 'FACT_EXTRACTION', 'FACT_VERIFICATION', 'REPORT_GENERATION', 'EMAIL_DELIVERY', 'RECOVERY', 'MAINTENANCE']),
  idempotencyKey: z.string().trim().min(8).max(240), input: z.unknown().optional(), maxAttempts: z.int().min(1).max(5).default(3),
  trigger: z.enum(['SCHEDULED', 'MANUAL', 'RECOVERY']).default('SCHEDULED')
})

export function jobService({ write, read, now = () => new Date() }) {
  return {
    async execute(raw, handler) {
      const data = parseInput(inputSchema, raw)
      if (typeof handler !== 'function') throw new TypeError('A job handler is required')
      const claim = await write(repo => repo.claim({ ...data, at: now() }))
      if (!claim.claimed) return { skipped: true, status: claim.row.status, jobId: claim.row.id }
      let result
      try {
        result = await handler(data.input)
      } catch (error) {
        const code = error instanceof DomainError ? error.code : 'JOB_FAILED'
        const row = await write(repo => repo.finish({ jobId: claim.row.id, attemptId: claim.attempt.id, status: 'FAILED', errorCode: code, at: now() }))
        return { skipped: false, jobId: row.id, status: row.status, errorCode: code, ...safeCause(error) }
      }
      const row = await write(repo => repo.finish({ jobId: claim.row.id, attemptId: claim.attempt.id, status: 'COMPLETED', result: result ?? {}, at: now() }))
      return { skipped: false, jobId: row.id, status: row.status, result }
    },
    async recoverStale({ minutes = 20, limit = 50 } = {}) {
      const input = parseInput(z.strictObject({ minutes: z.int().min(1).max(1440), limit: z.int().min(1).max(200) }), { minutes, limit })
      const stale = await read(repo => repo.stale(new Date(+now() - input.minutes * 60000), input.limit))
      let recovered = 0
      for (const row of stale) if (await write(repo => repo.recover(row.id, now()))) recovered++
      return { inspected: stale.length, recovered }
    }
  }
}
