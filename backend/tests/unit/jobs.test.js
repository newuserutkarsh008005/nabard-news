import { expect, it, vi } from 'vitest'
import { jobService } from '../../src/modules/jobs/job.service.js'
import { jobRepository } from '../../src/modules/jobs/job.repository.js'

function setup() {
  const rows = new Map()
  const attempts = []
  let sequence = 0
  const repo = {
    claim: async input => {
      let row = rows.get(input.idempotencyKey)
      if (!row) { row = { id: `job${++sequence}`, status: 'QUEUED', attemptCount: 0, maxAttempts: input.maxAttempts }; rows.set(input.idempotencyKey, row) }
      if (row.status === 'COMPLETED' || row.status === 'RUNNING' || row.attemptCount >= row.maxAttempts) return { claimed: false, row }
      row.status = 'RUNNING'; row.attemptCount++
      const attempt = { id: `attempt${attempts.length + 1}` }; attempts.push({ ...attempt, job: row.id, status: 'RUNNING' })
      return { claimed: true, row, attempt }
    },
    finish: async ({ jobId, attemptId, status, result, errorCode }) => {
      const row = [...rows.values()].find(item => item.id === jobId)
      row.status = status; row.result = result; row.errorCode = errorCode
      attempts.find(item => item.id === attemptId).status = status
      return row
    }, stale: async () => [], recover: vi.fn()
  }
  return { service: jobService({ read: work => work(repo), write: work => work(repo) }), repo, rows, attempts }
}

it('runs a bounded idempotent job once', async () => {
  const { service } = setup()
  const handler = vi.fn(async () => ({ count: 1 }))
  await expect(service.execute({ jobType: 'REPORT_GENERATION', idempotencyKey: 'daily-2026-12-27' }, handler)).resolves.toMatchObject({ status: 'COMPLETED', result: { count: 1 } })
  await expect(service.execute({ jobType: 'REPORT_GENERATION', idempotencyKey: 'daily-2026-12-27' }, handler)).resolves.toMatchObject({ skipped: true, status: 'COMPLETED' })
  expect(handler).toHaveBeenCalledTimes(1)
})

it('records a safe error code and permits bounded retry on the same key', async () => {
  const { service, attempts } = setup()
  await expect(service.execute({ jobType: 'RECOVERY', idempotencyKey: 'recovery-2026-12-27' }, async () => { throw new Error('private detail') })).resolves.toMatchObject({ status: 'FAILED', errorCode: 'JOB_FAILED' })
  await service.execute({ jobType: 'RECOVERY', idempotencyKey: 'recovery-2026-12-27' }, async () => ({ recovered: 2 }))
  expect(attempts).toHaveLength(2)
  expect(attempts[0].status).toBe('FAILED')
})

it('returns only safe error identifiers for a failed job handler', async () => {
  const { service } = setup()
  const error = Object.assign(new Error('must not leak'), { code: 'ECONNRESET' })
  await expect(service.execute({ jobType: 'ARTICLE_PROCESSING', idempotencyKey: 'article-process-1' }, async () => { throw error }))
    .resolves.toMatchObject({ errorCode: 'JOB_FAILED', causeCode: 'ECONNRESET', causeName: 'Error' })
  expect(JSON.stringify(error)).not.toContain('must not leak')
})

it('rejects malformed idempotency configuration', async () => {
  const { service } = setup()
  await expect(service.execute({ jobType: 'MAINTENANCE', idempotencyKey: 'x' }, async () => {})).rejects.toMatchObject({ code: 'INVALID_INPUT' })
})

it('persists the supplied job trigger when claiming a job', async () => {
  const at = new Date('2026-12-27T00:00:00Z')
  const tx = {
    jobExecution: {
      upsert: vi.fn().mockResolvedValue({ id: 'job-1' }),
      findUniqueOrThrow: vi.fn().mockResolvedValue({ id: 'job-1', jobType: 'ARTICLE_PROCESSING', input: { limit: 100 }, status: 'QUEUED', attemptCount: 0, maxAttempts: 3 }),
      update: vi.fn().mockResolvedValue({ id: 'job-1', status: 'RUNNING' })
    },
    jobAttempt: { create: vi.fn().mockResolvedValue({ id: 'attempt-1' }) },
    $queryRaw: vi.fn()
  }
  await jobRepository(tx).claim({ jobType: 'ARTICLE_PROCESSING', idempotencyKey: 'manual-articles-2026-12-27', input: { limit: 100 }, maxAttempts: 3, trigger: 'MANUAL', at })
  expect(tx.jobExecution.upsert).toHaveBeenCalledWith(expect.objectContaining({
    create: expect.objectContaining({ jobType: 'ARTICLE_PROCESSING', trigger: 'MANUAL' })
  }))
})
