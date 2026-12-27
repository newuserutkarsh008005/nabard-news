import { expect, it, vi } from 'vitest'
import { z } from 'zod'
import { adapterRegistry, retentionPolicy } from '../../src/modules/sources/adapter-registry.js'
import { sourceService } from '../../src/modules/sources/source.service.js'
import { sourceRepository } from '../../src/modules/sources/source.repository.js'

const definition = {
  key: 'test-feed', type: 'OFFICIAL', baseUrls: ['https://fixture.invalid/updates'],
  config: z.strictObject({ topic: z.enum(['banks', 'markets']) }), collect: vi.fn()
}
const input = {
  name: 'Test source', slug: 'test-publisher', type: 'OFFICIAL', adapterKey: definition.key,
  baseUrl: definition.baseUrls[0], config: { topic: 'banks' }
}

function fixture() {
  let at = new Date('2026-12-27T00:00:00Z')
  const state = { source: { ...input, id: 's', requestIntervalSec: 60, status: 'ACTIVE',
    pollingEnabled: true, contentPermission: 'METADATA_ONLY' }, runs: [], checkpoint: null }
  const repo = {
    register: vi.fn(data => ({ id: 's', ...data })),
    get: () => state.source,
    healthSource: () => state.source,
    lock: vi.fn(() => state.source),
    update: vi.fn((id, data) => Object.assign(state.source, data)),
    running: () => state.runs.find(row => row.status === 'RUNNING'),
    start: (sourceId, startedAt) => {
      const row = { id: String(state.runs.length + 1), startedAt, status: 'RUNNING' }
      state.runs.push(row)
      return row
    },
    finish: vi.fn((id, sourceId, data) => Object.assign(state.runs.find(row => row.id === id), data)),
    latest: () => state.runs.at(-1),
    checkpoint: () => state.checkpoint,
    resetCheckpoint: () => { state.checkpoint = null },
    advance: vi.fn((id, data) => { state.checkpoint = { ...state.checkpoint, ...data } }),
    history: vi.fn(() => state.runs)
  }
  const service = sourceService({
    registry: adapterRegistry([definition]), read: fn => fn(repo), write: fn => fn(repo), now: () => at
  })
  return { service, state, repo, advance: seconds => { at = new Date(+at + 1000 * seconds) } }
}

it('registers paused with an explicit permission review and no network calls', async () => {
  const { service, repo } = fixture()
  await service.register(input)
  expect(repo.register).toHaveBeenCalledWith(expect.objectContaining({
    status: 'PAUSED', pollingEnabled: false, contentPermission: 'UNKNOWN'
  }))
  expect(definition.collect).not.toHaveBeenCalled()
  expect(() => adapterRegistry([definition, definition])).toThrow(/duplicate/)
})

it('uses the atomic create path for a one-record source registration', async () => {
  const { service, repo } = fixture()
  const create = vi.fn(work => work(repo))
  const write = vi.fn(work => work(repo))
  const standalone = sourceService({ registry: adapterRegistry([definition]), read: work => work(repo), write, create })
  await standalone.register(input)
  expect(create).toHaveBeenCalledOnce()
  expect(write).not.toHaveBeenCalled()
})

it.each([
  { baseUrl: 'malformed' }, { baseUrl: 'http://fixture.invalid/updates' },
  { baseUrl: 'https://fixture.invalid.evil.invalid/updates' }, { baseUrl: 'https://a:b@fixture.invalid/updates' },
  { baseUrl: 'https://fixture.invalid/updates?token=test' }, { adapterKey: 'unregistered' },
  { config: { topic: 'banks', token: 'private' } }, { type: 'NEWS' }, { pollingEnabled: true }
])('rejects unsafe source registration %o', async changes => {
  const { service, repo } = fixture()
  await expect(service.register({ ...input, ...changes })).rejects.toMatchObject({ code: 'INVALID_INPUT' })
  expect(repo.register).not.toHaveBeenCalled()
})

it.each([{}, { status: 'OTHER' }, { pollingEnabled: 'false' }, { priority: -1 }, { priority: 101 },
  { requestIntervalSec: 0 }, { requestIntervalSec: 1.5 }, { contentPermission: 'FULL_CONTENT_ALLOWED' },
  { adapterKey: 'custom' }, { config: {} }, { baseUrl: 'https://fixture.invalid' }
])('rejects invalid control patches %o', async controls => {
  const { service, repo } = fixture()
  await expect(service.update('s', controls)).rejects.toMatchObject({ code: 'INVALID_INPUT' })
  expect(repo.lock).not.toHaveBeenCalled()
})

it('applies least retention for each permission', () => {
  expect(retentionPolicy('UNKNOWN')).toEqual({ metadata: false, excerpts: false, fullContent: false })
  expect(retentionPolicy('METADATA_ONLY')).toEqual({ metadata: true, excerpts: false, fullContent: false })
  expect(retentionPolicy('EXCERPTS_ONLY')).toEqual({ metadata: true, excerpts: true, fullContent: false })
  expect(retentionPolicy('FULL_CONTENT_ALLOWED')).toEqual({ metadata: true, excerpts: true, fullContent: true })
})

it.each([{ status: 'DISABLED' }, { status: 'PAUSED' }, { pollingEnabled: false }, { contentPermission: 'UNKNOWN' }])('blocks ineligible source %o', async changes => {
  const { service, state } = fixture()
  Object.assign(state.source, changes)
  await expect(service.start('s')).rejects.toMatchObject({ code: 'SOURCE_NOT_ELIGIBLE' })
  expect(state.runs).toEqual([])
})

it('prevents overlapping runs, rate violations, stale finishes and checkpoint regression', async () => {
  const { service, state, advance } = fixture()
  const first = await service.start('s')
  expect(first.context.retention.fullContent).toBe(false)
  expect(first.collect).toBe(definition.collect)
  await expect(service.start('s')).rejects.toMatchObject({ code: 'SOURCE_BUSY' })
  const checkpoint = { cursor: 'page2', lastItemDate: new Date('2026-12-25T00:00:00Z') }
  await service.finish('s', first.run.id, { status: 'COMPLETED', discovered: 3, inserted: 2, duplicates: 1, checkpoint })
  const success = state.source.lastSuccessfulAt
  advance(59)
  await expect(service.start('s')).rejects.toMatchObject({ code: 'SOURCE_THROTTLED' })
  advance(1)
  const second = await service.start('s')
  expect(second.context.checkpoint).toMatchObject(checkpoint)
  await expect(service.finish('s', first.run.id, { status: 'COMPLETED' })).rejects.toMatchObject({ code: 'STALE_RUN' })
  await expect(service.finish('s', second.run.id, {
    status: 'COMPLETED', checkpoint: { lastItemDate: new Date(0) }
  })).rejects.toMatchObject({ code: 'STALE_CHECKPOINT' })
  await service.finish('s', second.run.id, { status: 'FAILED', failureCode: 'TIMEOUT' })
  expect(state.source.lastSuccessfulAt).toBe(success)
  expect(state.checkpoint).toMatchObject(checkpoint)
  expect((await service.health('s')).failureCode).toBe('TIMEOUT')
  state.runs.at(-1).errorMessage = 'private trace'
  expect(JSON.stringify(await service.health('s'))).not.toContain('private trace')
})

it('cancels on permission revocation and prevents a late checkpoint commit', async () => {
  const { service, state } = fixture()
  const { run } = await service.start('s')
  await service.setPermission('s', 'UNKNOWN')
  expect(state.runs[0].status).toBe('CANCELLED')
  await expect(service.finish('s', run.id, { status: 'COMPLETED' })).rejects.toMatchObject({ code: 'STALE_RUN' })
  expect(state.checkpoint).toBeNull()
})

it('pauses a source after an access-denied collection result', async () => {
  const { service, state } = fixture()
  const { run } = await service.start('s')
  await service.finish('s', run.id, { status: 'FAILED', failureCode: 'ACCESS_DENIED' })
  expect(state.source).toMatchObject({ status: 'PAUSED', pollingEnabled: false })
  expect((await service.health('s')).failureCode).toBe('ACCESS_DENIED')
})

it('requires a fresh permission decision after configuration changes', async () => {
  const { service, state } = fixture()
  await expect(service.configure('s', { topic: 'markets' })).rejects.toMatchObject({ code: 'SOURCE_BUSY' })
  await service.update('s', { status: 'PAUSED' })
  state.checkpoint = { cursor: 'old-scope' }
  await service.configure('s', { topic: 'markets' })
  expect(state.checkpoint).toBeNull()
  expect(state.source).toMatchObject({ pollingEnabled: false, contentPermission: 'UNKNOWN', config: { topic: 'markets' } })
})

it.each([{ status: 'COMPLETED', failed: 1, discovered: 1 }, { status: 'FAILED', checkpoint: { cursor: 'bad' } },
  { status: 'PARTIAL', inserted: 2, discovered: 1 }, { status: 'RUNNING' }, { status: 'FAILED', failureCode: 'raw exception' }
])('rejects invalid run results %o before writes', async data => {
  const { service, repo } = fixture()
  await expect(service.finish('s', 'r', data)).rejects.toMatchObject({ code: 'INVALID_INPUT' })
  expect(repo.lock).not.toHaveBeenCalled()
})

it('paginates legacy null start times and binds cursors to the source', async () => {
  const { service, state, repo } = fixture()
  state.runs.push({ id: 'z', startedAt: null }, { id: 'y', startedAt: null })
  const page = await service.runs('s', { limit: 1 })
  expect(page.items).toEqual([{ id: 'z', startedAt: null, completedAt: null }])
  await service.runs('s', { cursor: page.nextCursor })
  expect(repo.history.mock.calls[1][1].after).toEqual({ timestamp: null, id: 'z' })
  await expect(service.runs('other', { cursor: page.nextCursor })).rejects.toMatchObject({ code: 'INVALID_INPUT' })
})

it('excludes private configuration and raw errors from repository projections', async () => {
  const findMany = vi.fn()
  const repo = sourceRepository({ source: { findMany }, sourceRun: { findMany } })
  await repo.list({ filters: { type: 'NEWS' }, limit: 2 })
  await repo.history('s', { after: { timestamp: null, id: 'x' }, limit: 5 })
  expect(findMany.mock.calls[0][0]).toMatchObject({ where: { type: 'NEWS' }, take: 3 })
  expect(findMany.mock.calls[1][0].where).toEqual({ sourceId: 's', startedAt: null, id: { lt: 'x' } })
  for (const [query] of findMany.mock.calls) {
    for (const field of ['baseUrl','config','adapterKey','errorMessage','metadata','cursor']) {
      expect(query.select).not.toHaveProperty(field)
    }
  }
})

it('checks stored URL and adapter options again at claim time', async () => {
  const { state, service, repo } = fixture()
  state.source.baseUrl = 'https://unapproved.invalid/'
  await expect(service.start('s')).rejects.toMatchObject({ code: 'INVALID_INPUT' })
  expect(repo.update).not.toHaveBeenCalled()
  expect(state.runs).toHaveLength(0)
})

it('cancels on pause and keeps the prior successful checkpoint', async () => {
  const { service, state } = fixture()
  state.checkpoint = { cursor: 'saved' }
  const { run } = await service.start('s')
  await service.update('s', { status: 'PAUSED' })
  await expect(service.finish('s', run.id, { status: 'COMPLETED' })).rejects.toMatchObject({ code: 'STALE_RUN' })
  expect(state.checkpoint).toEqual({ cursor: 'saved' })
})

it('defaults to no eligible adapters and validates page bounds', async () => {
  const read = vi.fn()
  const sources = sourceService({ registry: adapterRegistry(), read })
  expect(await sources.due()).toEqual([])
  await expect(sources.due(101)).rejects.toMatchObject({ code: 'INVALID_INPUT' })
  expect(read).not.toHaveBeenCalled()
})
