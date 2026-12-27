import { sourceRepository } from '../sources/source.repository.js'
import { pendingEntries, planBatch } from '../normalization/normalization.service.js'

const identity = {
  id: true, normalizedTitle: true, contentHash: true, publishedAt: true, duplicateOfId: true
}

async function loadExisting(tx, sourceId, entries) {
  // Legacy Phase 5 rows can contain tracking parameters before or after a meaningful query key.
  const urls = entries.flatMap(row => [row.originalUrl, row.canonicalUrl])
  const legacy = new Set(entries.map(row => row.canonicalUrl.split(/[?#]/, 1)[0]))
  const existing = await tx.article.findMany({
    where: {
      sourceId,
      OR: [
        { canonicalUrl: { in: urls } },
        { status: 'EXTRACTED', OR: [...legacy].map(prefix => ({
          canonicalUrl: { startsWith: prefix.replace(/[\\%_]/g, '\\$&') }
        })) }
      ]
    },
    select: {
      ...identity, canonicalUrl: true, title: true, externalId: true, author: true, description: true,
      articleVersion_article: {
        orderBy: { versionNumber: 'desc' }, take: 1,
        select: { id: true, versionNumber: true, publisher: true, metadata: true }
      }
    },
    orderBy: [{ discoveredAt: 'asc' }, { id: 'asc' }]
  })
  // Avoid copying all retained article bodies into memory on each feed replay.
  const legacyVersions = existing.map(row => row.articleVersion_article[0])
    .filter(version => version && !version.metadata?.captureKey)
  if (legacyVersions.length) {
    const bodies = await tx.articleVersion.findMany({
      where: { id: { in: legacyVersions.map(version => version.id) } }, select: { id: true, content: true }
    })
    const content = new Map(bodies.map(row => [row.id, row.content]))
    for (const version of legacyVersions) version.content = content.get(version.id)
  }
  return existing
}

async function loadCandidates(tx, entries) {
  const hashes = entries.map(row => row.contentHash).filter(Boolean)
  const titles = entries.map(row => row.normalizedTitle)
  const dates = entries.map(row => row.publishedAt).filter(Boolean)
  const matches = [{ normalizedTitle: { in: titles } }]
  if (hashes.length) matches.push({ contentHash: { in: hashes } })
  const orderBy = [{ discoveredAt: 'asc' }, { id: 'asc' }]
  const exact = await tx.article.findMany({
    where: { duplicateOfId: null, OR: matches }, select: identity, orderBy
  })
  if (!dates.length) return exact
  const span = 48 * 3600000
  const nearby = await tx.article.findMany({
    where: { duplicateOfId: null, publishedAt: {
      gte: new Date(Math.min(...dates) - span), lte: new Date(Math.max(...dates) + span)
    } },
    select: identity, orderBy: [{ publishedAt: 'desc' }, { id: 'asc' }], take: 1000
  })
  return exact.concat(nearby)
}

export function collectionRepository(tx) {
  return {
    ...sourceRepository(tx),
    async insertBatch(sourceId, sourceRunId, publisher, entries) {
      if (!entries.length) return { inserted: 0, revised: 0, linked: 0 }
      // Serialize cross-source representative selection. Network calls and hashing happen before this lock.
      await tx.$queryRaw`SELECT 1 AS acquired FROM pg_advisory_xact_lock(624019, 6)`
      const existing = await loadExisting(tx, sourceId, entries)
      const changes = pendingEntries(entries, existing)
      if (!changes.pending.length) return { inserted: 0, revised: 0, linked: 0 }
      const candidates = await loadCandidates(tx, changes.pending.map(item => item.row))
      const { added, changed, versions } = planBatch({
        sourceId, sourceRunId, publisher, changes, candidates
      })
      if (added.length) await tx.article.createMany({ data: added })
      if (changed.length) {
        // Do not keep old links pointed at a revised primary whose meaning may have changed.
        const obsolete = changed.filter(row => row.invalidateLinks).map(row => row.id)
        if (obsolete.length) {
          await tx.article.updateMany({ where: { duplicateOfId: { in: obsolete } }, data: { duplicateOfId: null } })
        }
        for (const { id, data } of changed) await tx.article.update({ where: { id }, data })
      }
      if (versions.length) await tx.articleVersion.createMany({ data: versions })
      return {
        inserted: added.length, revised: versions.length - added.length,
        linked: added.filter(row => row.duplicateOfId !== null).length
      }
    }
  }
}
