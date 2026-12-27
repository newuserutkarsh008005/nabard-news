import { DomainError } from '../../common/errors/domain-error.js'

function stable(value) {
  if (Array.isArray(value)) return value.map(stable)
  if (value && typeof value === 'object') return Object.fromEntries(Object.keys(value).sort().map(key => [key, stable(value[key])]))
  return value
}

export function jobRepository(tx) {
  return {
    async claim({ jobType, idempotencyKey, input, maxAttempts, trigger, at }) {
      const created = await tx.jobExecution.upsert({
        where: { idempotencyKey },
        create: { jobType, idempotencyKey, input, maxAttempts, trigger, status: 'QUEUED' },
        update: {}
      })
      await tx.$queryRaw`SELECT id FROM "JobExecution" WHERE id=${created.id} FOR UPDATE`
      const row = await tx.jobExecution.findUniqueOrThrow({ where: { id: created.id } })
      if (row.jobType !== jobType || JSON.stringify(stable(row.input ?? {})) !== JSON.stringify(stable(input ?? {}))) throw new DomainError('WRITE_CONFLICT')
      if (row.status === 'COMPLETED' || row.status === 'RUNNING' || row.attemptCount >= row.maxAttempts) return { claimed: false, row }
      const attemptNumber = row.attemptCount + 1
      const updated = await tx.jobExecution.update({ where: { id: row.id }, data: { status: 'RUNNING', startedAt: at, completedAt: null, attemptCount: attemptNumber } })
      const attempt = await tx.jobAttempt.create({ data: { jobExecutionId: row.id, attemptNumber, status: 'RUNNING', startedAt: at } })
      return { claimed: true, row: updated, attempt }
    },
    async finish({ jobId, attemptId, status, result, errorCode, at }) {
      await tx.jobAttempt.update({ where: { id: attemptId }, data: { status, completedAt: at, errorMessage: errorCode ?? null } })
      return tx.jobExecution.update({ where: { id: jobId }, data: { status, result, errorMessage: errorCode ?? null, completedAt: at } })
    },
    stale(cutoff, limit) {
      return tx.jobExecution.findMany({ where: { status: 'RUNNING', startedAt: { lt: cutoff } }, orderBy: [{ startedAt: 'asc' }, { id: 'asc' }], take: limit, select: { id: true, attemptCount: true, maxAttempts: true } })
    },
    async recover(id, at) {
      await tx.$queryRaw`SELECT id FROM "JobExecution" WHERE id=${id} FOR UPDATE`
      const row = await tx.jobExecution.findUniqueOrThrow({ where: { id } })
      if (row.status !== 'RUNNING') return false
      await tx.jobAttempt.updateMany({ where: { jobExecutionId: id, attemptNumber: row.attemptCount, status: 'RUNNING' }, data: { status: 'FAILED', completedAt: at, errorMessage: 'STALE_RUN_RECOVERED' } })
      await tx.jobExecution.update({ where: { id }, data: { status: row.attemptCount < row.maxAttempts ? 'QUEUED' : 'FAILED', completedAt: at, errorMessage: 'STALE_RUN_RECOVERED' } })
      return true
    }
  }
}
