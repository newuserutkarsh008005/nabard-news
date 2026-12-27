export function rankingRepository(tx) {
  return {
    async config() {
      return tx.appSetting.findMany({ where: { key: { in: ['relevanceWeights', 'relevanceThreshold'] } }, select: { key: true, value: true } })
    },
    pending(limit) {
      return tx.development.findMany({ where: { status: 'ACTIVE', relevanceScore: null }, orderBy: [{ firstReportedAt: 'desc' }, { id: 'asc' }], take: limit, select: { id: true } })
    },
    async development(id) {
      const row = await tx.development.findUnique({ where: { id }, select: {
        id: true, isRegulatory: true, firstReportedAt: true,
        developmentArticle_development: { select: { article: { select: {
          publishedAt: true,
          articleVersion_article: { orderBy: { versionNumber: 'desc' }, take: 1, select: { articleCategory_articleVersion: { select: { category: { select: { slug: true } } } } } },
          articleEntity_article: { select: { entity: { select: { normalizedName: true } } } }
        } } } },
        fact_development: { select: { numericValue: true, unit: true, objectValue: true } },
        regulatoryUpdate_development: { select: { status: true } }
      } })
      return row
    },
    saveScore(id, result, at) {
      return (async () => {
        await tx.scoreHistory.create({ data: {
          developmentId: id, score: result.score, components: { components: result.components, weights: result.weights, protectedInclusion: result.protectedInclusion }, scoringVersion: result.scoringVersion, explanation: result.explanation, createdAt: at
        } })
        return tx.development.update({ where: { id }, data: { relevanceScore: result.score } })
      })()
    }
  }
}
