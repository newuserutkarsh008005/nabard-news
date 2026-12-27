import { DomainError } from '../../common/errors/domain-error.js'

const role = 'BFSI_RULE_MENTION'
const stage = 'BFSI_CLASSIFICATION'

export function classificationRepository(db) {
  return {
    pending(limit) {
      return db.article.findMany({
        where: {
          status: 'NORMALIZED',
          source: { contentPermission: { not: 'UNKNOWN' } },
          articleVersion_article: { some: {} }
        },
        select: { id: true }, take: limit, orderBy: [{ discoveredAt: 'asc' }, { id: 'asc' }]
      })
    },
    async lock(id) {
      // Use the same source-before-article order as collection and permission changes.
      const [source] = await db.$queryRaw`
        SELECT s.type::text AS type, s."adapterKey", s."baseUrl", s."contentPermission"::text AS permission
        FROM "Source" s JOIN "Article" a ON a."sourceId"=s.id WHERE a.id=${id} FOR SHARE OF s`
      if (!source) throw new DomainError('MISSING_RESOURCE')
      const [article] = await db.$queryRaw`SELECT id, status::text FROM "Article" WHERE id=${id} FOR UPDATE`
      if (!article) throw new DomainError('MISSING_RESOURCE')
      return { source, article }
    },
    latest(articleId, policy) {
      return db.articleVersion.findFirstOrThrow({
        where: { articleId }, orderBy: { versionNumber: 'desc' },
        select: {
          id: true, title: true, canonicalUrl: true, versionNumber: true,
          metadata: policy.excerpts, content: policy.fullContent
        }
      })
    },
    async previous(articleVersionId) {
      const last = await db.articleProcessingRun.findFirst({
        where: { articleVersionId, stage, status: 'COMPLETED' },
        orderBy: [{ completedAt: 'desc' }, { id: 'desc' }], select: { result: true }
      })
      return last?.result
    },
    async assignCategories(articleVersionId, ruleVersion, labels) {
      if (!labels.length) return
      await db.category.createMany({
        data: labels.map(({ slug, name }) => ({ slug, name })), skipDuplicates: true
      })
      const rows = await db.category.findMany({
        where: { slug: { in: labels.map(row => row.slug) }, isActive: true },
        select: { slug: true, id: true }
      })
      const ids = new Map(rows.map(row => [row.slug, row.id]))
      if (ids.size !== labels.length) throw new DomainError('CATEGORY_INACTIVE')
      await db.articleCategory.createMany({
        data: labels.map(({ slug, explanation }) => ({
          articleVersionId, categoryId: ids.get(slug), ruleVersion, explanation
        })), skipDuplicates: true
      })
    },
    async replaceMentions(articleId, mentions) {
      await db.articleEntity.deleteMany({ where: { articleId, role } })
      if (!mentions.length) return
      const data = mentions.map(({ name, entityType, aliases }) => ({
        name, normalizedName: name.toLowerCase(), entityType, aliases
      }))
      await db.entity.createMany({ data, skipDuplicates: true })
      const entities = await db.entity.findMany({
        where: { OR: data.map(({ normalizedName, entityType }) => ({ normalizedName, entityType })) },
        select: { id: true }
      })
      await db.articleEntity.createMany({
        data: entities.map(entity => ({ articleId, entityId: entity.id, role })), skipDuplicates: true
      })
    },
    async save(articleId, articleVersionId, result, startedAt, completedAt) {
      await db.articleProcessingRun.create({ data: {
        articleVersionId, stage, status: 'COMPLETED', startedAt, completedAt, result
      } })
      await db.article.update({ where: { id: articleId }, data: {
        status: result.isRelevant ? 'PROCESSED' : 'REJECTED',
        isRelevant: result.isRelevant,
        relevanceReason: result.isRelevant ? result.explanation : null,
        rejectionReason: result.isRelevant ? null : result.explanation,
        relevanceScore: null
      } })
    },
    history(articleId, limit) {
      return db.articleProcessingRun.findMany({
        where: { stage, articleVersion: { articleId } },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: limit,
        select: { id: true, articleVersionId: true, status: true, completedAt: true, result: true }
      })
    }
  }
}
