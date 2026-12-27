import { istRange } from '../../common/utils/ist.js'
import { DomainError } from '../../common/errors/domain-error.js'

export function compilerRepository(tx) {
  return {
    async candidates(start, end, limit = 40) {
      return tx.development.findMany({
        where: { status: 'ACTIVE', OR: [ { relevanceScore: { gte: 40 } }, { isRegulatory: true, relevanceScore: { not: null } } ],
          developmentArticle_development: { some: { article: { publishedAt: istRange(start, end), duplicateOfId: null } } } },
        orderBy: [{ relevanceScore: 'desc' }, { firstReportedAt: 'desc' }, { id: 'asc' }], take: limit,
        select: {
          id: true, title: true, summary: true, isRegulatory: true, relevanceScore: true,
          regulatoryUpdate_development: { select: { authority: true, title: true, status: true, officialDocumentUrl: true, effectiveDate: true } },
          fact_development: { select: { id: true, statement: true, status: true, numericValue: true, unit: true,
            factEvidence_fact: { orderBy: { id: 'asc' }, select: { id: true, articleVersionId: true, supports: true, location: true, articleVersion: { select: { canonicalUrl: true, publisher: true } } } } } },
          developmentArticle_development: { where: { article: { publishedAt: istRange(start, end), duplicateOfId: null } }, orderBy: [{ isPrimary: 'desc' }, { article: { publishedAt: 'desc' } }], select: { article: { select: {
            id: true, publishedAt: true, source: { select: { name: true } },
            articleVersion_article: { orderBy: { versionNumber: 'desc' }, take: 1, select: { id: true, title: true, canonicalUrl: true, publisher: true, articleCategory_articleVersion: { select: { category: { select: { slug: true } } } } } }
          } } } }
        }
      })
    },
    async identity(type, periodStart, periodEnd) {
      return tx.report.upsert({ where: { type_periodStart_periodEnd: { type, periodStart: new Date(`${periodStart}T00:00:00Z`), periodEnd: new Date(`${periodEnd}T00:00:00Z`) } }, create: { type, periodStart: new Date(`${periodStart}T00:00:00Z`), periodEnd: new Date(`${periodEnd}T00:00:00Z`) }, update: {} })
    },
    async nextRevision(reportId) {
      const revisions = await tx.reportRevision.findMany({ where: { reportId }, orderBy: { revisionNumber: 'desc' }, take: 1 })
      const last = revisions[0]
      if (last && last.status !== 'PUBLISHED') return last
      return tx.reportRevision.create({ data: { reportId, revisionNumber: (last?.revisionNumber ?? 0) + 1, status: 'DRAFT', title: 'BFSI Intelligence', content: {} } })
    },
    async saveDraft(id, title, executiveSummary, content, members) {
      const current = await tx.reportRevision.findUniqueOrThrow({ where: { id } })
      if (current.status === 'PUBLISHED') throw new DomainError('REVISION_NOT_READY')
      await tx.reportArticle.deleteMany({ where: { reportRevisionId: id } })
      for (const member of members) await tx.reportArticle.create({ data: { reportRevisionId: id, ...member } })
      return tx.reportRevision.update({ where: { id }, data: { title, executiveSummary, content, status: 'READY' } })
    },
    async publish(id, publishedAt) {
      const [locked] = await tx.$queryRaw`SELECT status::text FROM "ReportRevision" WHERE id=${id} FOR UPDATE`
      if (!locked) return null
      if (locked.status !== 'READY') return { status: locked.status }
      const [membership] = await tx.$queryRaw`SELECT count(*)::int AS count, bool_and(snapshot IS NOT NULL) AS complete FROM "ReportArticle" WHERE "reportRevisionId"=${id}`
      if (!membership?.count || !membership.complete) throw new DomainError('REPORT_SNAPSHOT_INVALID')
      return tx.reportRevision.update({ where: { id }, data: { status: 'PUBLISHED', publishedAt } })
    }
  }
}
