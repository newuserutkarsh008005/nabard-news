import { z } from 'zod'
import { DomainError, parseInput } from '../../common/errors/domain-error.js'

const id = z.string().trim().min(1)
const reviewInput = z.strictObject({
  factId: id, expectedRevision: z.int().nonnegative(), reason: z.string().trim().min(3).max(1000),
  decision: z.enum(['APPROVE', 'REJECT', 'NEEDS_MORE_EVIDENCE', 'MARK_CONFLICTING']),
  supportId: id.nullable().default(null), resolvedEvidenceIds: z.array(id).default([])
})
const evidenceInput = z.strictObject({
  factId: id, expectedRevision: z.int().nonnegative(), articleVersionId: id,
  evidenceType: z.enum(['OFFICIAL_DOCUMENT', 'OFFICIAL_ANNOUNCEMENT', 'NEWS_ARTICLE', 'PRESS_RELEASE', 'OTHER']),
  excerpt: z.string().trim().min(1).max(1200).nullable().default(null), supports: z.boolean()
})

// Human review identity is fixed by this service; model output never chooses a reviewer.
export function factService(run, { read, ai } = {}) {
  return {
    async verifyPending(limit = 25) {
      if (!read || !ai) throw new TypeError('Fact verification dependencies are not configured')
      const count = parseInput(z.int().min(1).max(100), limit)
      const candidates = await read(repository => repository.pendingVerification(count))
      const results = []
      for (const fact of candidates) {
        const evidence = fact.factEvidence_fact.map(row => ({
          id: row.id, articleVersionId: row.articleVersion.id, excerpt: row.excerpt, evidenceType: row.evidenceType,
          title: row.articleVersion.title, publisher: row.articleVersion.publisher,
          url: row.articleVersion.canonicalUrl,
          publishedAt: row.articleVersion.publishedAt ?? row.articleVersion.capturedAt,
          source: row.articleVersion.article.source
        }))
        const result = await ai.execute('verifyFact', { statement: fact.statement, evidence })
        const verdict = result.value
        if (result.provider === 'RULE_BASED') {
          results.push({ factId: fact.id, status: 'UNVERIFIED', reason: 'AI provider unavailable' })
          continue
        }
        const assessmentById = new Map(verdict.assessments.map(item => [item.evidenceId, item]))
        const complete = assessmentById.size === evidence.length && evidence.every(item => assessmentById.has(item.id))
        const assessed = evidence.map(item => ({ evidence: item, assessment: assessmentById.get(item.id) })).filter(item => item.assessment)
        const supports = assessed.filter(item => item.assessment.outcome === 'SUPPORTS')
        const contradicts = assessed.filter(item => item.assessment.outcome === 'CONTRADICTS')
        const direction = supports.length && contradicts.length ? 'CONFLICTING' : supports.length ? 'SUPPORTS' : contradicts.length ? 'CONTRADICTS' : 'INSUFFICIENT'
        const decisive = complete && assessed.length === evidence.length && assessed.every(item => item.assessment.outcome !== 'UNCLEAR')
        const supportive = direction === 'CONTRADICTS' ? contradicts : supports
        const authoritative = supportive.some(item => item.evidence.source.type === 'OFFICIAL')
        const independentNews = new Set(supportive.filter(item => item.evidence.source.type === 'NEWS').map(item => item.evidence.source.slug)).size
        const current = supportive.every(item => {
          const age = Date.now() - new Date(item.evidence.publishedAt).getTime()
          return Number.isFinite(age) && age >= 0 && age <= 90 * 24 * 60 * 60 * 1000
        })
        const thresholdMet = verdict.confidence >= 90 && current && (authoritative || independentNews >= 2)
        let decision = null
        if (verdict.sector !== 'OUT_OF_SCOPE' && decisive && direction === 'SUPPORTS' && thresholdMet) decision = 'APPROVE'
        if (verdict.sector !== 'OUT_OF_SCOPE' && decisive && direction === 'CONTRADICTS' && thresholdMet) decision = 'REJECT'
        const conflictSources = new Set(assessed.filter(item => item.assessment.outcome !== 'UNCLEAR').map(item => item.evidence.source.slug))
        if (verdict.sector !== 'OUT_OF_SCOPE' && decisive && direction === 'CONFLICTING' && verdict.confidence >= 75 && current && conflictSources.size >= 2) decision = 'MARK_CONFLICTING'
        const assessments = assessed.filter(item => item.assessment.outcome !== 'UNCLEAR').map(({ evidence: item, assessment }) => ({
          articleVersionId: item.articleVersionId,
          evidenceType: item.source.type === 'OFFICIAL' ? 'OFFICIAL_ANNOUNCEMENT' : 'NEWS_ARTICLE',
          excerpt: item.excerpt,
          supports: assessment.outcome === 'SUPPORTS'
        }))
        const resolvedEvidenceIds = decision === 'APPROVE' ? assessed.filter(item => item.evidence.supports === false && item.assessment.outcome === 'SUPPORTS').map(item => item.evidence.id) : []
        const reason = `AI ${verdict.sector} assessment (${result.provider}/${result.model}, ${verdict.confidence}%): ${verdict.reason}`
        const saved = await run(repository => repository.recordAutomatedReview({
          factId: fact.id, expectedRevision: fact.revision, confidence: verdict.confidence,
          reason: reason.slice(0, 1000), decision: decision ?? 'NEEDS_MORE_EVIDENCE', assessments, resolvedEvidenceIds
        }))
        results.push({ factId: fact.id, ...(saved.stale || saved.skipped ? { status: 'SKIPPED' } : { status: saved.fact.status, decision: decision ?? 'NEEDS_MORE_EVIDENCE', confidence: verdict.confidence, sector: verdict.sector, reason: verdict.reason }) })
      }
      return { selected: candidates.length, processed: results.filter(item => item.status !== 'SKIPPED').length, verified: results.filter(item => item.status === 'VERIFIED').length, rejected: results.filter(item => item.status === 'REJECTED').length, conflicted: results.filter(item => item.status === 'CONFLICTED').length, unverified: results.filter(item => item.status === 'UNVERIFIED').length, results }
    },
    async extract(articleVersionId) {
      if (!read || !ai) throw new TypeError('Fact extraction dependencies are not configured')
      const key = parseInput(id, articleVersionId)
      const version = await read(repository => repository.extractionVersion(key))
      if (!version) throw new DomainError('MISSING_RESOURCE')
      const description = version.description?.slice(0, 500) ?? null
      const content = version.content?.slice(0, 24000) ?? null
      const sourceText = [version.title, description, content].filter(Boolean).join('\n')
      const result = await ai.execute('extractFacts', { title: version.title, description, content })
      const facts = result.value.facts.map(fact => {
        let evidenceExcerpt = null
        const normalized = fact.statement.toLocaleLowerCase('en-US')
        for (const sentence of sourceText.split(/(?<=[.!?])\s+/u)) {
          if (sentence.length <= 1200 && sentence.trim() && normalized.split(/\W+/u).filter(t => t.length > 4).some(t => sentence.toLocaleLowerCase('en-US').includes(t))) {
            evidenceExcerpt = sentence.trim()
            break
          }
        }
        return { ...fact, evidenceExcerpt }
      })
      const rows = await run(repository => repository.persistExtracted(key, result.provider, facts, version.developmentId, version.sourceType))
      return { articleVersionId: key, provider: result.provider, model: result.model, extracted: rows.length, facts: rows }
    },
    async extractPending(limit = 25) {
      if (!read || !ai) throw new TypeError('Fact extraction dependencies are not configured')
      const count = parseInput(z.int().min(1).max(100), limit)
      const versions = await read(repository => repository.pendingVersions(count))
      const results = []
      for (const version of versions) {
        try { results.push(await this.extract(version.id)) }
        catch (error) {
          if (error instanceof DomainError) results.push({ articleVersionId: version.id, errorCode: error.code })
          else throw error
        }
      }
      return { selected: versions.length, processed: results.filter(item => !item.errorCode).length, failed: results.filter(item => item.errorCode), results }
    },
    async addEvidence(input) {
      const data = parseInput(evidenceInput, input)
      const result = await run(repository => repository.addEvidence(data))
      if (!result) throw new DomainError('MISSING_RESOURCE')
      if (result.stale) throw new DomainError('STALE_FACT')
      if (result.missingVersion) throw new DomainError('MISSING_RESOURCE')
      if (result.invalidExcerpt) throw new DomainError('EVIDENCE_EXCERPT_MISMATCH')
      return result
    },
    review(input) {
      const review = parseInput(reviewInput, { decision: 'APPROVE', ...input })
      return run(async repository => {
        const fact = await repository.lock(review.factId)
        if (!fact) throw new DomainError('MISSING_RESOURCE')
        if (fact.revision !== review.expectedRevision) throw new DomainError('STALE_FACT')
        const evidence = await repository.evidence(review.factId)
        const conflicts = evidence.filter(row => row.supports === false)
        const resolved = new Set(review.resolvedEvidenceIds)
        if (review.decision === 'APPROVE' && (!evidence.some(row => row.id === review.supportId && row.supports === true)
          || conflicts.length !== review.resolvedEvidenceIds.length || !conflicts.every(row => resolved.has(row.id)))) {
          throw new DomainError('UNRESOLVED_EVIDENCE')
        }
        if (review.decision === 'MARK_CONFLICTING' && !conflicts.length) throw new DomainError('UNRESOLVED_EVIDENCE')
        if (review.decision !== 'APPROVE' && (review.supportId || review.resolvedEvidenceIds.length)) throw new DomainError('UNRESOLVED_EVIDENCE')
        return repository.recordReview(review)
      })
    },
    approve(input) {
      return this.review({ ...input, decision: 'APPROVE' })
    }
  }
}
