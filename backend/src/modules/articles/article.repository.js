const select = {
  id: true, title: true, canonicalUrl: true, sourceId: true, publishedAt: true,
  discoveredAt: true, status: true, relevanceScore: true, isRelevant: true, duplicateOfId: true,
  source: { select: { name: true, type: true } },
  articleVersion_article: { orderBy: { versionNumber: 'desc' }, take: 1, select: {
    id: true, versionNumber: true, title: true, publisher: true, canonicalUrl: true, capturedAt: true,
    articleCategory_articleVersion: { select: { category: { select: { slug: true, name: true } }, confidence: true, ruleVersion: true, explanation: true } }
  } },
  articleEntity_article: { select: { role: true, entity: { select: { name: true, entityType: true } } } }
}

export function articleRepository(client) {
  return {
    get(id) {
      return client.article.findUnique({ where: { id }, select })
    },
    list({ filters, publishedAt, after, take }) {
      const { q, categoryId, sourceId, status, isRelevant, isDuplicate } = filters
      const where = {}
      if (sourceId) where.sourceId = sourceId
      if (status) where.status = status
      if (publishedAt) where.publishedAt = publishedAt
      if (isRelevant !== undefined) where.isRelevant = isRelevant
      if (isDuplicate !== undefined) where.duplicateOfId = isDuplicate ? { not: null } : null
      if (q) where.title = { contains: q.replace(/[\\%_]/g, '\\$&'), mode: 'insensitive' }
      if (categoryId) {
        where.articleVersion_article = { some: { articleCategory_articleVersion: { some: { categoryId } } } }
      }
      if (after) {
        where.OR = [
          { discoveredAt: { lt: after.timestamp } },
          { discoveredAt: after.timestamp, id: { lt: after.id } }
        ]
      }
      return client.article.findMany({ where, select, take, orderBy: [{ discoveredAt: 'desc' }, { id: 'desc' }] })
    }
  }
}
