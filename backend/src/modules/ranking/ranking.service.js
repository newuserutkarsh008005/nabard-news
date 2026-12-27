import { DomainError, parseInput } from '../../common/errors/domain-error.js'
import { scoreDevelopment, factorSignals } from './score.js'
import { z } from 'zod'

export function rankingService({ read, write, now = () => new Date(), weights, threshold = 60 }) {
  return {
    async pending(limit = 50) {
      const count = parseInput(z.int().min(1).max(200), limit)
      const rows = await read(repo => repo.pending(count))
      const scores = []
      for (const row of rows) scores.push(await this.score(row.id))
      return { selected: rows.length, scored: scores.length, scores }
    },
    async score(id) {
      const key = parseInput(z.string().trim().min(1), id)
      const row = await read(repo => repo.development(key))
      if (!row) throw new DomainError('MISSING_RESOURCE')
      const articles = row.developmentArticle_development.map(link => link.article)
      const categories = [...new Set(articles.flatMap(article => article.articleVersion_article[0]?.articleCategory_articleVersion.map(item => item.category.slug) ?? []))]
      const entities = new Set(articles.flatMap(article => article.articleEntity_article.map(item => item.entity.normalizedName)))
      const publishedAt = articles.map(article => article.publishedAt).filter(Boolean).sort((a, b) => +b - +a)[0] ?? row.firstReportedAt
      const regulatoryStatus = row.regulatoryUpdate_development.map(item => item.status)
      const officialAction = row.isRegulatory && regulatoryStatus.some(status => ['APPROVED', 'NOTIFIED', 'EFFECTIVE', 'IMPLEMENTED'].includes(status))
      const factors = factorSignals({ categories, isRegulatory: row.isRegulatory, hasMaterialFigure: row.fact_development.some(fact => fact.numericValue !== null), nationalEntities: entities.size, publishedAt, now: now(), officialAction })
      const configRows = await read(repo => repo.config ? repo.config() : [])
      const configuredWeights = configRows.find(item => item.key === 'relevanceWeights')?.value ?? weights
      const configuredThreshold = configRows.find(item => item.key === 'relevanceThreshold')?.value ?? threshold
      const result = scoreDevelopment(factors, configuredWeights, configuredThreshold)
      await write(repo => repo.saveScore(key, result, now()))
      return { developmentId: key, ...result }
    }
  }
}
