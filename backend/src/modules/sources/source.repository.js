import prismaPackage from '@prisma/client'

const { Prisma } = prismaPackage

const summary = {
  id: true, name: true, slug: true, type: true, status: true, pollingEnabled: true,
  priority: true, requestIntervalSec: true, contentPermission: true, lastAttemptAt: true,
  lastSuccessfulAt: true, createdAt: true
}
const runFields = {
  id: true, status: true, startedAt: true, completedAt: true,
  discovered: true, inserted: true, duplicates: true, failed: true
}

function boundary(field, after) {
  if (!after) return {}
  if (after.timestamp === null) return { [field]: null, id: { lt: after.id } }
  const OR = [{ [field]: { lt: after.timestamp } }, { [field]: after.timestamp, id: { lt: after.id } }]
  if (field === 'startedAt') OR.push({ startedAt: null })
  return { OR }
}

export function sourceRepository(db) {
  return {
    register(data) {
      return db.source.create({ data, select: summary })
    },
    get(id) {
      return db.source.findUniqueOrThrow({ where: { id }, select: summary })
    },
    getBySlug(slug) {
      return db.source.findUniqueOrThrow({ where: { slug }, select: summary })
    },
    list({ filters, after, limit }) {
      return db.source.findMany({
        where: { ...filters, ...boundary('createdAt', after) }, select: summary,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: limit + 1
      })
    },
    history(sourceId, { after, limit }) {
      return db.sourceRun.findMany({
        where: { sourceId, ...boundary('startedAt', after) }, select: runFields,
        orderBy: [{ startedAt: { sort: 'desc', nulls: 'last' } }, { id: 'desc' }], take: limit + 1
      })
    },
    due(at, limit, keys) {
      return db.$queryRaw`
        SELECT s.id FROM "Source" s
        WHERE s."adapterKey" IN (${Prisma.join(keys)}) AND s.status='ACTIVE' AND s."pollingEnabled" AND s."contentPermission" <> 'UNKNOWN'
        AND (s."lastAttemptAt" IS NULL OR s."lastAttemptAt" + s."requestIntervalSec" * interval '1 second' <= ${at})
        AND NOT EXISTS (SELECT 1 FROM "SourceRun" r WHERE r."sourceId"=s.id AND r.status='RUNNING')
        ORDER BY s.priority DESC, s."lastAttemptAt" ASC NULLS FIRST, s.id ASC LIMIT ${limit}`
    },
    async lock(id) {
      await db.$queryRaw`SELECT id FROM "Source" WHERE id=${id} FOR UPDATE`
      return db.source.findUniqueOrThrow({ where: { id } })
    },
    update(id, data) {
      return db.source.update({ where: { id }, data, select: summary })
    },
    running(sourceId) {
      return db.sourceRun.findFirst({ where: { sourceId, status: 'RUNNING' }, select: runFields })
    },
    healthSource(id) {
      return db.source.findUniqueOrThrow({ where: { id }, select: { ...summary, adapterKey: true } })
    },
    latest(sourceId) {
      return db.sourceRun.findFirst({
        where: { sourceId, startedAt: { not: null } }, orderBy: [{ startedAt: 'desc' }, { id: 'desc' }],
        select: { ...runFields, errorMessage: true }
      })
    },
    start(sourceId, startedAt) {
      return db.sourceRun.create({ data: { sourceId, startedAt, status: 'RUNNING' }, select: runFields })
    },
    finish(id, sourceId, data) {
      return db.sourceRun.update({ where: { id, sourceId, status: 'RUNNING' }, data, select: runFields })
    },
    checkpoint(sourceId) {
      return db.ingestionCursor.findUnique({
        where: { sourceId }, select: { cursor: true, lastItemDate: true, lastRunAt: true }
      })
    },
    resetCheckpoint(sourceId) {
      return db.ingestionCursor.deleteMany({ where: { sourceId } })
    },
    advance(sourceId, data) {
      return db.ingestionCursor.upsert({ where: { sourceId }, create: { sourceId, ...data }, update: data })
    }
  }
}
