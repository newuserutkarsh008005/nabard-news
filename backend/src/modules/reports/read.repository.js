export function reportReadRepository(client) {
  return {
    list(limit) {
      return client.report.findMany({
        where: { reportRevision_report: { some: { status: 'PUBLISHED' } } },
        orderBy: [{ periodStart: 'desc' }, { id: 'asc' }], take: limit,
        select: { id: true, type: true, periodStart: true, periodEnd: true,
          reportRevision_report: { where: { status: 'PUBLISHED' }, orderBy: { revisionNumber: 'desc' }, take: 1,
            select: { id: true, revisionNumber: true, title: true, executiveSummary: true, publishedAt: true, pdfStorageUrl: true } } }
      })
    },
    get(id) {
      return client.reportRevision.findFirst({ where: { id, status: 'PUBLISHED' }, include: {
        report: { select: { id: true, type: true, periodStart: true, periodEnd: true } },
        reportArticle_reportRevision: { orderBy: [{ position: 'asc' }, { id: 'asc' }], select: { section: true, position: true, relevanceScore: true, snapshot: true } }
      } })
    }
  }
}
