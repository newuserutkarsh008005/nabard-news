export function reportRepository(tx) {
  return {
    async lockRevision(id) {
      const { reportId } = await tx.reportRevision.findUniqueOrThrow({ where: { id }, select: { reportId: true } })
      await tx.$queryRaw`SELECT id FROM "Report" WHERE id=${reportId} FOR UPDATE`
      const [revision] = await tx.$queryRaw`SELECT status::text FROM "ReportRevision" WHERE id=${id} FOR UPDATE`
      return revision
    },
    version(id) {
      return tx.articleVersion.findUniqueOrThrow({
        where: { id }, select: { title: true, publisher: true, canonicalUrl: true, articleId: true }
      })
    },
    async citedFact(factId) {
      const [fact] = await tx.$queryRaw`SELECT id, statement, status::text FROM "Fact" WHERE id=${factId} FOR SHARE`
      if (!fact) return null
      const rows = await tx.factEvidence.findMany({
        where: { factId }, include: { articleVersion: { select: { canonicalUrl: true } } }, orderBy: { id: 'asc' }
      })
      return { fact, rows }
    },
    clear(reportRevisionId) {
      return tx.reportArticle.deleteMany({ where: { reportRevisionId } })
    },
    add(data) {
      return tx.reportArticle.create({ data })
    },
    publish(id, publishedAt) {
      return tx.reportRevision.update({ where: { id }, data: { status: 'PUBLISHED', publishedAt } })
    }
  }
}
