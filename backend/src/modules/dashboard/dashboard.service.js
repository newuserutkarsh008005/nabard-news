import { z } from 'zod'
import { DomainError, parseInput } from '../../common/errors/domain-error.js'

const limit = z.int().min(1).max(100).default(30)
const id = z.string().trim().min(1).max(256)

export function dashboardService(repository, { ai } = {}) {
  async function withAnalystSummaries(rows) {
    if (!ai || !rows.length) return rows
    const resultById = new Map()
    for (let offset = 0; offset < rows.length; offset += 40) {
      const batch = rows.slice(offset, offset + 40)
      const stories = batch.flatMap(row => {
        const primary = row.developmentArticle_development?.[0]?.article
        if (!primary?.canonicalUrl) return []
        return [{
          storyId: row.id, section: row.isRegulatory ? 'regulatory' : 'BFSI',
          title: primary.title || row.title, summary: row.summary,
          publisher: primary.source?.name || 'Source', sourceUrl: primary.canonicalUrl,
          relevanceScore: Number(row.relevanceScore), verifiedFacts: [], regulatory: row.isRegulatory
        }]
      })
      if (!stories.length) continue
      const analysis = await ai.execute('reportAnalysis', {
        reportType: 'DEVELOPMENTS', period: null, developmentCount: stories.length,
        articleCount: stories.length, stories
      })
      for (const item of analysis.value.storyAnalyses) resultById.set(item.storyId, item)
    }
    return rows.map(row => ({
      ...row,
      analystAnalysis: resultById.get(row.id) ?? {
        technicalAnalysis: 'The captured source does not provide enough detail for a supported technical or sector assessment.',
        financialAnalysis: 'The captured material does not quantify this development’s financial impact.',
        keySignals: [], limitations: ['No captured source URL was available for AI analysis.']
      }
    }))
  }
  return {
    async developments(input = {}) {
      const rows = await repository.developments(parseInput(z.strictObject({ limit, status: z.enum(['ACTIVE', 'ARCHIVED']).default('ACTIVE'), since: z.iso.datetime().optional(), until: z.iso.datetime().optional() }), input))
      return withAnalystSummaries(rows)
    },
    async development(rawId) {
      const row = await repository.development(parseInput(id, rawId))
      if (!row) throw new DomainError('MISSING_RESOURCE')
      return (await withAnalystSummaries([row]))[0]
    },
    async regulations(input = {}) {
      return repository.regulations(parseInput(z.strictObject({ limit, status: z.enum(['PROPOSED','DRAFT','APPROVED','NOTIFIED','EFFECTIVE','IMPLEMENTED','WITHDRAWN','SUPERSEDED']).optional(), authority: z.string().trim().min(1).max(180).optional() }), input))
    },
    async facts(input = {}) {
      return repository.facts(parseInput(z.strictObject({ limit, status: z.enum(['UNVERIFIED','SUPPORTED','CONFLICTED','VERIFIED','REJECTED']).optional(), subject: z.string().trim().min(1).max(180).optional() }), input))
    },
    jobs(rawLimit = 30) { return repository.jobs(parseInput(limit, rawLimit)) }
  }
}
