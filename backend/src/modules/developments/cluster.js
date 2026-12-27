import { z } from 'zod'
import { DomainError, parseInput } from '../../common/errors/domain-error.js'

const inputSchema = z.strictObject({
  articleId: z.string().trim().min(1),
  versionId: z.string().trim().min(1),
  title: z.string().trim().min(8).max(500),
  publishedAt: z.date().nullable(),
  categorySlugs: z.array(z.string().trim().min(1)).max(20),
  entityNames: z.array(z.string().trim().min(1)).max(30),
  isRegulatory: z.boolean().default(false)
})

const tokenSet = text => new Set(text.toLocaleLowerCase('en-US').normalize('NFKC')
  .replace(/[^\p{L}\p{N}%.$-]+/gu, ' ').split(/\s+/u).filter(token => token.length > 2))

export function similarity(left, right) {
  const a = tokenSet(left)
  const b = tokenSet(right)
  if (!a.size || !b.size) return 0
  let intersection = 0
  for (const item of a) if (b.has(item)) intersection++
  return intersection / (a.size + b.size - intersection)
}

export function clusterService({ repository, now = () => new Date(), threshold = 0.55, windowHours = 96 }) {
  async function assign(raw) {
    const article = parseInput(inputSchema, raw)
    return repository.transaction(async tx => {
      if (await tx.hasArticle(article.articleId)) throw new DomainError('ARTICLE_ALREADY_CLUSTERED')
      const candidates = await tx.candidates({
        publishedAt: article.publishedAt,
        since: article.publishedAt ? new Date(+article.publishedAt - windowHours * 3600000) : null,
        until: article.publishedAt ? new Date(+article.publishedAt + windowHours * 3600000) : null,
        categorySlugs: article.categorySlugs,
        entityNames: article.entityNames
      })
      const ranked = candidates.map(candidate => {
        const titleScore = similarity(article.title, candidate.title)
        const categories = article.categorySlugs.filter(value => candidate.categorySlugs.includes(value)).length
        const entities = article.entityNames.filter(value => candidate.entityNames.includes(value)).length
        const evidenceScore = (categories ? 0.12 : 0) + Math.min(entities, 2) * 0.12
        const timeDeltaHours = article.publishedAt && candidate.eventDate
          ? Math.abs(+article.publishedAt - +candidate.eventDate) / 3600000 : null
        const score = Math.min(1, titleScore + evidenceScore)
        return { ...candidate, titleScore, score, timeDeltaHours }
      }).filter(candidate => candidate.score >= threshold
        && (candidate.timeDeltaHours === null || candidate.timeDeltaHours <= windowHours))
        .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
      const best = ranked[0]
      if (best) {
        await tx.attach({ developmentId: best.id, articleId: article.articleId, relationship: 'RELATED_COVERAGE', isPrimary: false })
        await tx.touch(best.id, article.publishedAt ?? now())
        return { developmentId: best.id, created: false, score: best.score, candidateCount: ranked.length }
      }
      const development = await tx.create({
        title: article.title, firstReportedAt: article.publishedAt ?? now(),
        eventDate: article.publishedAt, isRegulatory: article.isRegulatory
      })
      await tx.attach({ developmentId: development.id, articleId: article.articleId, relationship: 'PRIMARY_REPORT', isPrimary: true })
      return { developmentId: development.id, created: true, score: 1, candidateCount: 0 }
    })
  }
  return {
    assign,
    async pending(limit = 50) {
      const size = parseInput(z.int().min(1).max(200), limit)
      const rows = await repository.pending(size)
      const results = []
      for (const row of rows) {
        const version = row.articleVersion_article[0]
        if (!version) continue
        results.push(await assign({ articleId: row.id, versionId: version.id, title: version.title, publishedAt: row.publishedAt,
          categorySlugs: version.articleCategory_articleVersion.map(item => item.category.slug),
          entityNames: row.articleEntity_article.map(item => item.entity.normalizedName),
          isRegulatory: version.articleCategory_articleVersion.some(item => item.category.slug === 'regulation') }))
      }
      return { selected: rows.length, clustered: results.length, developments: results }
    }
  }
}
