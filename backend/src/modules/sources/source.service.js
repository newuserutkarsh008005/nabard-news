import { z } from 'zod'
import { DomainError, parseInput } from '../../common/errors/domain-error.js'
import { pageRequest, pageResult } from '../../common/utils/pagination.js'
import { completion, historyQuery, identifier, key, listQuery, patch, permission, registration } from './source.schemas.js'
import { retentionPolicy } from './adapter-registry.js'

function summary({ createdAt, lastAttemptAt, lastSuccessfulAt, config, ...fields }) {
  return { ...fields, lastAttemptAt: lastAttemptAt?.toISOString() ?? null,
    lastSuccessfulAt: lastSuccessfulAt?.toISOString() ?? null }
}

function runSummary(run) {
  return { ...run, startedAt: run.startedAt?.toISOString() ?? null, completedAt: run.completedAt?.toISOString() ?? null }
}

function eligible(source) {
  return source.status === 'ACTIVE' && source.pollingEnabled && retentionPolicy(source.contentPermission).metadata
}

function nextAttempt(source) {
  return source.lastAttemptAt
    ? new Date(source.lastAttemptAt.getTime() + source.requestIntervalSec * 1000)
    : null
}

export function sourceService({ read, write, create, registry, now = () => new Date() }) {
  function change(id, data) {
    return write(async repo => {
      const source = await repo.lock(id)
      const active = await repo.running(id)
      if (active && (data.status === 'PAUSED' || data.status === 'DISABLED' || data.pollingEnabled === false
        || (data.requestIntervalSec !== undefined && data.requestIntervalSec !== source.requestIntervalSec)
        || (data.contentPermission !== undefined && data.contentPermission !== source.contentPermission))) {
        await repo.finish(active.id, id, { status: 'CANCELLED', completedAt: now() })
      }
      return summary(await repo.update(id, data))
    })
  }

  return {
    async register(input) {
      const source = parseInput(registration, input)
      registry.resolve(source)
      const insert = create ?? write
      return insert(async repo => summary(await repo.register({
        ...source, baseUrl: new URL(source.baseUrl).href, config: source.config ?? {},
        status: 'PAUSED', pollingEnabled: false, contentPermission: 'UNKNOWN'
      })))
    },
    async configure(id, config) {
      const key = parseInput(identifier, id)
      const data = parseInput(z.record(z.string(), z.json()), config)
      return write(async repo => {
        const source = await repo.lock(key)
        if (source.status === 'ACTIVE' || await repo.running(key)) throw new DomainError('SOURCE_BUSY')
        registry.resolve({ ...source, config: data })
        // A different feed may interpret an old page token as a different position.
        await repo.resetCheckpoint(key)
        return summary(await repo.update(key, { config: data, contentPermission: 'UNKNOWN', pollingEnabled: false, lastSuccessfulAt: null }))
      })
    },
    async update(id, input) {
      return change(parseInput(identifier, id), parseInput(patch, input))
    },
    async setPermission(id, value) {
      return change(parseInput(identifier, id), { contentPermission: parseInput(permission, value) })
    },
    async get(id) {
      const key = parseInput(identifier, id)
      return read(async repo => summary(await repo.get(key)))
    },
    async getBySlug(slug) {
      const sourceKey = parseInput(key, slug)
      return read(async repo => summary(await repo.getBySlug(sourceKey)))
    },
    async list(input = {}) {
      const page = pageRequest('sources', parseInput(listQuery, input))
      const rows = await read(repo => repo.list(page))
      const { items, nextCursor } = pageResult(rows, page, 'createdAt')
      return { items: items.map(summary), nextCursor }
    },
    async runs(id, input = {}) {
      const key = parseInput(identifier, id)
      const page = pageRequest('source-runs:' + key, parseInput(historyQuery, input), { nullableTime: true })
      return read(async repo => {
        await repo.get(key)
        const { items, nextCursor } = pageResult(await repo.history(key, page), page, 'startedAt')
        return { items: items.map(runSummary), nextCursor }
      })
    },
    async health(id) {
      const key = parseInput(identifier, id)
      return read(async repo => {
        const { adapterKey, ...source } = await repo.healthSource(key)
        const latest = await repo.latest(key)
        const adapterAvailable = registry.keys.includes(adapterKey)
        const { errorMessage, ...safeRun } = latest ?? {}
        const failureCode = completion.shape.failureCode.safeParse(errorMessage)
        return {
          ...summary(source), eligible: eligible(source) && adapterAvailable, adapterAvailable,
          latestRun: latest ? runSummary(safeRun) : null,
          failureCode: failureCode.success ? failureCode.data : null,
          nextAllowedAt: nextAttempt(source)?.toISOString() ?? null
        }
      })
    },
    async due(limit = 25) {
      const size = parseInput(z.int().min(1).max(100), limit)
      if (!registry.keys.length) return []
      return read(async repo => (await repo.due(now(), size, registry.keys)).map(row => row.id))
    },
    async start(id) {
      const key = parseInput(identifier, id)
      return write(async repo => {
        const source = await repo.lock(key)
        if (!eligible(source)) throw new DomainError('SOURCE_NOT_ELIGIBLE')
        if (await repo.running(key)) throw new DomainError('SOURCE_BUSY')
        const startedAt = now()
        const allowedAt = nextAttempt(source)
        if (allowedAt && allowedAt > startedAt) throw new DomainError('SOURCE_THROTTLED')
        const { config, collect } = registry.resolve(parseInput(registration, {
          name: source.name, slug: source.slug, type: source.type, baseUrl: source.baseUrl,
          adapterKey: source.adapterKey, config: source.config ?? {}
        }))
        const checkpoint = await repo.checkpoint(key)
        await repo.update(key, { lastAttemptAt: startedAt })
        const run = await repo.start(key, startedAt)
        // Return the trusted adapter to the worker. Network I/O stays outside the transaction.
        return {
          run: runSummary(run), collect,
          context: {
            sourceId: key, baseUrl: source.baseUrl, config, checkpoint,
            requestIntervalSec: source.requestIntervalSec, retention: retentionPolicy(source.contentPermission)
          }
        }
      })
    },
    async assertActive(id, runId) {
      const key = parseInput(identifier, id)
      const expected = parseInput(identifier, runId)
      return read(async repo => {
        const active = await repo.running(key)
        if (active?.id !== expected) throw new DomainError('STALE_RUN')
      })
    },
    async finish(id, runId, input) {
      const key = parseInput(identifier, id)
      const expected = parseInput(identifier, runId)
      const result = parseInput(completion, input)
      return write(async repo => {
        await repo.lock(key)
        const active = await repo.running(key)
        if (active?.id !== expected) throw new DomainError('STALE_RUN')
        if (result.status === 'FAILED' && result.failureCode === 'ACCESS_DENIED') {
          await repo.update(key, { status: 'PAUSED', pollingEnabled: false })
        }
        return finishLocked(repo, active, key, result, now)
      })
    }
  }
}

// Caller owns the source row lock and has matched the active run inside this transaction.
export async function finishLocked(repo, active, key, input, now, metadata) {
  const { checkpoint, failureCode, ...result } = parseInput(completion, input)
  const completedAt = now()
  if (active.startedAt > completedAt) throw new DomainError('STALE_RUN')
  if (result.status === 'COMPLETED') {
    const prior = await repo.checkpoint(key)
    if (checkpoint?.lastItemDate && prior?.lastItemDate && checkpoint.lastItemDate < prior.lastItemDate) {
      throw new DomainError('STALE_CHECKPOINT')
    }
    await repo.advance(key, { ...checkpoint, lastRunAt: completedAt })
    await repo.update(key, { lastSuccessfulAt: completedAt })
  }
  return runSummary(await repo.finish(active.id, key, { ...result, ...(metadata && { metadata }), errorMessage: failureCode ?? null, completedAt }))
}
