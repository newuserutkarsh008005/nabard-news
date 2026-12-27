export function developmentRepository(client) {
  return {
    pending(limit = 50) {
      return client.article.findMany({ where: { status: 'PROCESSED', duplicateOfId: null, developmentArticle_article: { none: {} } },
        orderBy: [{ publishedAt: 'desc' }, { id: 'asc' }], take: limit, select: {
          id: true, publishedAt: true, articleVersion_article: { orderBy: { versionNumber: 'desc' }, take: 1, select: {
            id: true, title: true, articleCategory_articleVersion: { select: { category: { select: { slug: true } } } }
          } }, articleEntity_article: { select: { entity: { select: { normalizedName: true } } } }
        } })
    },
    transaction(work) {
      return client.$transaction(async tx => work({
        async hasArticle(articleId) {
          return Boolean(await tx.developmentArticle.findFirst({ where: { articleId }, select: { id: true } }))
        },
        async candidates({ since, until, categorySlugs, entityNames }) {
          const rows = await tx.development.findMany({
            where: { status: 'ACTIVE', ...(since && until ? { eventDate: { gte: since, lte: until } } : {}) },
            orderBy: [{ lastUpdatedAt: 'desc' }, { id: 'asc' }], take: 250,
            select: {
              id: true, title: true, eventDate: true,
              developmentArticle_development: { select: { article: { select: {
                articleVersion_article: { orderBy: { versionNumber: 'desc' }, take: 1, select: {
                  articleCategory_articleVersion: { where: { category: { slug: { in: categorySlugs } } }, select: { category: { select: { slug: true } } } }
                } },
                articleEntity_article: { where: { entity: { normalizedName: { in: entityNames.map(x => x.toLocaleLowerCase('en-US')) } } }, select: { entity: { select: { normalizedName: true } } } }
              } } } }
            }
          })
          return rows.map(row => {
            const linked = row.developmentArticle_development.map(item => item.article)
            return { id: row.id, title: row.title, eventDate: row.eventDate,
              categorySlugs: [...new Set(linked.flatMap(article => article.articleVersion_article[0]?.articleCategory_articleVersion.map(x => x.category.slug) ?? []))],
              entityNames: [...new Set(linked.flatMap(article => article.articleEntity_article.map(x => x.entity.normalizedName)))] }
          })
        },
        create(data) { return tx.development.create({ data }) },
        attach(data) { return tx.developmentArticle.create({ data }) },
        touch(id, at) {
          return tx.development.update({ where: { id }, data: { lastUpdatedAt: at } })
        }
      }))
    }
  }
}
