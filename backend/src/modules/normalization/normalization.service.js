import { randomUUID } from 'node:crypto'
import { bodyFingerprint, canonicalUrl, captureKey } from './normalize.js'
import { duplicateIndex } from './match.js'

function priorKey(article) {
  const version = article.articleVersion_article[0]
  if (!version) return null
  if (version.metadata?.captureKey) return version.metadata.captureKey
  // Older captures were saved before fingerprinting was enabled.
  return captureKey({ ...article, contentHash: bodyFingerprint(version.content) }, version.publisher)
}

function snapshot(articleId, versionNumber, publisher, sourceRunId, row, match) {
  const { title, canonicalUrl, author, publishedAt, content, contentHash, description, originalUrl, externalId } = row
  return {
    articleId, versionNumber, publisher, title, canonicalUrl, author, publishedAt, content, contentHash,
    metadata: {
      sourceRunId, originalUrl, description, externalId, captureKey: row.captureKey,
      normalizationVersion: 1, match: match ?? null
    }
  }
}

export function pendingEntries(entries, existing) {
  const stored = new Map()
  for (const article of existing) {
    const url = canonicalUrl(article.canonicalUrl)
    if (!stored.has(url) || article.canonicalUrl === url) stored.set(url, article)
  }

  const pending = []
  const replaced = new Set()
  for (const row of entries) {
    const old = stored.get(row.canonicalUrl)
    const prior = old ? priorKey(old) : null
    if (old && prior === row.captureKey && old.canonicalUrl === row.canonicalUrl
      && old.normalizedTitle === row.normalizedTitle && old.contentHash === row.contentHash) continue
    if (old) replaced.add(old.id)
    pending.push({ row, old, prior })
  }

  return { pending, replaced }
}

export function planBatch({ sourceId, sourceRunId, publisher, entries, existing, candidates, changes }) {
  const { pending, replaced } = changes ?? pendingEntries(entries, existing)
  const added = []
  const changed = []
  const versions = []
  const index = duplicateIndex()
  // A correction cannot be its own parent or point to another superseded record.
  for (const candidate of candidates) {
    if (!replaced.has(candidate.id)) index.add(candidate)
  }
  for (const { row, old, prior } of pending) {
    const id = old?.id ?? randomUUID()
    const match = index.match(row)
    const { content, captureKey: fingerprint, ...fields } = row
    const data = {
      ...fields, status: 'NORMALIZED', duplicateOfId: match?.id ?? null,
      isRelevant: false, relevanceReason: null, rejectionReason: null, relevanceScore: null
    }
    if (old) {
      const invalidateLinks = old.contentHash !== data.contentHash || old.normalizedTitle !== data.normalizedTitle
        || +old.publishedAt !== +data.publishedAt || data.duplicateOfId !== null
      changed.push({ id, data, invalidateLinks })
    } else {
      added.push({ id, sourceId, sourceRunId, ...data })
    }
    const latest = old?.articleVersion_article[0]
    if (!latest || prior !== fingerprint) {
      versions.push(snapshot(id, (latest?.versionNumber ?? 0) + 1, publisher, sourceRunId, row, match))
    }
    index.add({ id, ...data })
  }
  return { added, changed, versions }
}
