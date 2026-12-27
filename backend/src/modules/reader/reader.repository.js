export function readerRepository(client) {
  return {
    preferences(readerKeyHash) {
      return client.readerFeedback.findMany({
        where: { readerKeyHash }, orderBy: { createdAt: 'desc' }, take: 100,
        select: { type: true, rating: true, title: true, content: true, whyItMatters: true,
          development: { select: { title: true, summary: true, primaryCategory: { select: { slug: true } }, isRegulatory: true } } }
      })
    },
    async rate({ readerKeyHash, developmentId, rating }) {
      return client.readerFeedback.upsert({
        where: { readerKeyHash_developmentId_type: { readerKeyHash, developmentId, type: 'UTILITY_RATING' } },
        create: { readerKeyHash, developmentId, rating, type: 'UTILITY_RATING' },
        update: { rating, createdAt: new Date() },
        select: { id: true, rating: true, createdAt: true }
      })
    },
    suggestion(input) {
      return client.readerFeedback.create({ data: { ...input, type: 'NEWS_SUGGESTION' }, select: { id: true, createdAt: true } })
    }
  }
}
