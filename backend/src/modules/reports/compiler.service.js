import { createHash } from 'node:crypto'
import { z } from 'zod'
import { DomainError, parseInput } from '../../common/errors/domain-error.js'
import { reportPeriod } from './period.js'

const candidateSchema = z.object({
  id: z.string(), title: z.string(), summary: z.string().nullable(), isRegulatory: z.boolean(), relevanceScore: z.unknown().nullable(),
  regulatoryUpdate_development: z.array(z.object({ authority: z.string(), title: z.string(), status: z.string(), officialDocumentUrl: z.string().nullable(), effectiveDate: z.date().nullable() })),
  fact_development: z.array(z.object({ id: z.string(), statement: z.string(), status: z.string(), numericValue: z.unknown().nullable(), unit: z.string().nullable(), factEvidence_fact: z.array(z.object({ id: z.string(), articleVersionId: z.string(), supports: z.boolean().nullable(), location: z.string().nullable(), articleVersion: z.object({ canonicalUrl: z.string(), publisher: z.string() }) })) })),
  developmentArticle_development: z.array(z.object({ article: z.object({ id: z.string(), publishedAt: z.date().nullable(), source: z.object({ name: z.string() }), articleVersion_article: z.array(z.object({ id: z.string(), title: z.string(), canonicalUrl: z.string(), publisher: z.string(), articleCategory_articleVersion: z.array(z.object({ category: z.object({ slug: z.string() }) })) })) }) }))
})

export function reportCompilerService({ read, write, ai, now = () => new Date(), maxDevelopments = 40 }) {
  return {
    async prepare(type) {
      const reportType = parseInput(z.enum(['DAILY', 'WEEKLY']), type)
      const period = reportPeriod(reportType, now())
      const records = await (read ?? write)(repo => repo.candidates(period.periodStart, period.periodEnd, maxDevelopments))
        const developments = records.map(record => candidateSchema.parse(record)).filter(record =>
          record.developmentArticle_development.some(item => item.article.articleVersion_article.length))
        const sections = { regulatory: [], banking: [], markets: [], insuranceFintech: [], economy: [] }
        const membership = []
        for (const development of developments) {
          const article = development.developmentArticle_development.find(item => item.article.articleVersion_article.length)?.article
          if (!article) continue
          const version = article.articleVersion_article[0]
          const verifiedFacts = development.fact_development.flatMap(fact => {
            if (fact.status !== 'VERIFIED') return []
            const supportingEvidence = fact.factEvidence_fact.filter(evidence => evidence.articleVersionId === version.id && evidence.supports === true)
            if (!supportingEvidence.length) return []
            return [{
              id: fact.id, statement: fact.statement, status: fact.status,
              evidence: supportingEvidence.map(evidence => ({ id: evidence.id, articleVersionId: evidence.articleVersionId, supports: evidence.supports, location: evidence.location })),
              citations: [...new Set(supportingEvidence.map(evidence => evidence.articleVersion.canonicalUrl).filter(Boolean))]
            }]
          })
          const score = development.relevanceScore === null ? null : Number(development.relevanceScore)
          // A development can span several days. Daily copy must describe this article.
          const daily = reportType === 'DAILY'
          const updates = development.regulatoryUpdate_development.filter(update =>
            !daily || update.officialDocumentUrl === version.canonicalUrl)
          const snapshot = { developmentId: development.id, summary: daily ? (verifiedFacts[0]?.statement ?? null) : development.summary,
            isRegulatory: development.isRegulatory,
            articleId: article.id, articleVersionId: version.id, title: version.title, publisher: version.publisher, url: version.canonicalUrl, publishedAt: article.publishedAt, score,
            facts: verifiedFacts,
            regulatory: updates.map(update => ({ ...update })) }
          const categories = version.articleCategory_articleVersion.map(item => item.category.slug)
          const target = development.isRegulatory ? sections.regulatory
            : categories.includes('insurance') || categories.includes('fintech') ? sections.insuranceFintech
              : categories.includes('financial-markets') ? sections.markets
                : categories.includes('economy') || categories.includes('government-schemes') ? sections.economy : sections.banking
          target.push(snapshot)
          if (!membership.some(item => item.articleId === article.id)) membership.push({ articleId: article.id, articleVersionId: version.id, section: development.isRegulatory ? 'regulatory' : target === sections.markets ? 'markets' : target === sections.insuranceFintech ? 'insurance-fintech' : target === sections.economy ? 'economy' : 'banking', position: membership.length, relevanceScore: score, snapshot })
        }
        const stories = Object.entries(sections).flatMap(([section, entries]) => entries.map(entry => ({
          storyId: entry.developmentId,
          section, title: entry.title, summary: entry.summary, publisher: entry.publisher,
          sourceUrl: entry.url, relevanceScore: entry.score,
          verifiedFacts: entry.facts.map(fact => fact.statement), regulatory: entry.regulatory
        })))
        const analysis = ai
          ? (await ai.execute('reportAnalysis', { reportType, period, developmentCount: developments.length, articleCount: membership.length, stories })).value
          : { executiveSummary: `This brief covers ${developments.length} developments across ${membership.length} source articles.`, technicalAnalysis: 'The captured reporting does not provide enough detail for a broader sector assessment.', financialAnalysis: 'The captured reporting does not quantify financial effects.', keySignals: [], limitations: ['Assessment is limited to the source material captured for this period.'], storyAnalyses: [] }
        const sourceById = new Map(stories.map(story => [story.storyId, story.sourceUrl]))
        const analysesById = new Map(analysis.storyAnalyses
          .filter(item => sourceById.get(item.storyId) === item.sourceUrl)
          .map(item => [item.storyId, item]))
        for (const entries of Object.values(sections)) for (const entry of entries) {
          entry.analystAnalysis = analysesById.get(entry.developmentId) ?? {
            technicalAnalysis: entry.summary ? `Source summary: ${entry.summary}` : 'The captured source does not contain enough detail to assess sector or operating effects.',
            financialAnalysis: 'The captured source does not quantify a financial effect.',
            keySignals: [], limitations: ['No additional assessment is available for this source.']
          }
        }
        const content = { period, sections, analysis, developmentCount: developments.length, articleCount: membership.length, generatedAt: now().toISOString() }
        const digest = createHash('sha256').update(JSON.stringify(content)).digest('hex')
      return write(async repo => {
        const report = await repo.identity(period.type, period.periodStart, period.periodEnd)
        const revision = await repo.nextRevision(report.id)
        const ready = await repo.saveDraft(revision.id, `${reportType === 'DAILY' ? 'Daily' : 'Weekly'} BFSI Intelligence · ${period.periodStart}${period.periodStart === period.periodEnd ? '' : ' to ' + period.periodEnd}`, analysis.executiveSummary, { ...content, contentHash: digest }, membership)
        return { reportId: report.id, revisionId: ready.id, revisionNumber: ready.revisionNumber, period, developmentCount: developments.length, articleCount: membership.length, contentHash: digest }
      })
    },
    async publish(revisionId) {
      const key = parseInput(z.string().trim().min(1), revisionId)
      const result = await write(repo => repo.publish(key, now()))
      if (!result) throw new DomainError('MISSING_RESOURCE')
      if (result.status !== 'PUBLISHED') throw new DomainError('REVISION_NOT_READY')
      return result
    }
  }
}
