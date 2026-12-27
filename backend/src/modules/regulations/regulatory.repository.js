export function regulatoryRepository(tx) {
  return {
    version(id) {
      return tx.articleVersion.findUnique({ where: { id }, select: { id: true, canonicalUrl: true, article: { select: { source: { select: { type: true } } } } } })
    },
    async lock(id) {
      await tx.$queryRaw`SELECT id FROM "RegulatoryUpdate" WHERE id=${id} FOR UPDATE`
      return tx.regulatoryUpdate.findUnique({ where: { id } })
    },
    create(data) {
      const { articleVersionId, ...values } = data
      return tx.regulatoryUpdate.create({ data: values })
    },
    history(data) { return tx.regulatoryStatusHistory.create({ data }) },
    async transition(data) {
      const { id, articleVersionId, status, reason, effectiveDate, complianceDeadline, predecessorId, previousStatus } = data
      const update = await tx.regulatoryUpdate.update({ where: { id }, data: { status, effectiveDate, complianceDeadline, predecessorId } })
      await tx.regulatoryStatusHistory.create({ data: { regulatoryUpdateId: id, previousStatus, newStatus: status, reason, articleVersionId } })
      return update
    }
  }
}
