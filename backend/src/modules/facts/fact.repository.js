import { retentionPolicy } from '../sources/adapter-registry.js'

export function factRepository(tx) {
  return {
    async pendingVerification(limit) {
      const pending = await tx.$queryRaw`SELECT f.id FROM "Fact" f
        WHERE f.status IN ('UNVERIFIED','SUPPORTED','CONFLICTED')
          AND EXISTS (SELECT 1 FROM "FactEvidence" e WHERE e."factId"=f.id AND e."assessedBy" IS DISTINCT FROM 'AI')
          AND NOT EXISTS (SELECT 1 FROM "FactReview" r WHERE r."factId"=f.id AND r.reviewer='AI' AND r.revision=f.revision)
        ORDER BY f."updatedAt" ASC, f.id ASC LIMIT ${limit}`
      if (!pending.length) return []
      const facts = await tx.fact.findMany({
        where: { id: { in: pending.map(row => row.id) } },
        orderBy: [{ updatedAt: 'asc' }, { id: 'asc' }],
        select: {
          id: true, statement: true, revision: true,
          factEvidence_fact: {
            where: { assessedBy: { not: 'AI' } },
            select: {
              id: true, excerpt: true, evidenceType: true, assessedBy: true,
              articleVersion: { select: {
                id: true, title: true, publisher: true, canonicalUrl: true, publishedAt: true, capturedAt: true,
                article: { select: { source: { select: { id: true, slug: true, name: true, type: true } } } }
              } }
            }
          }
        }
      })
      return facts
    },
    pendingVersions(limit) {
      return tx.articleVersion.findMany({
        where: { article: { is: { status: 'PROCESSED', duplicateOfId: null, developmentArticle_article: { some: {} } } }, articleProcessingRun_articleVersion: { none: { stage: 'FACT_EXTRACTION', status: 'COMPLETED' } } },
        orderBy: [{ capturedAt: 'desc' }, { id: 'asc' }], take: limit,
        select: { id: true, articleId: true, versionNumber: true, title: true }
      })
    },
    async extractionVersion(articleVersionId) {
      const version = await tx.articleVersion.findUnique({ where: { id: articleVersionId }, select: { id: true, title: true, content: true, metadata: true, publisher: true, canonicalUrl: true, articleId: true, article: { select: { source: { select: { type: true, contentPermission: true } }, developmentArticle_article: { take: 1, select: { developmentId: true } } } } } })
      if (!version) return null
      const permission = retentionPolicy(version.article.source.contentPermission)
      return { ...version, content: permission.fullContent ? version.content : null,
        description: permission.excerpts ? version.metadata?.description ?? null : null,
        sourceType: version.article.source.type, developmentId: version.article.developmentArticle_article[0]?.developmentId ?? null }
    },
    async persistExtracted(articleVersionId, extractedBy, facts, developmentId, sourceType) {
      const created = []
      for (const fact of facts) {
        const row = await tx.fact.create({ data: {
          statement: fact.statement, subject: fact.subject, predicate: fact.predicate,
          objectValue: fact.objectValue, numericValue: fact.numericValue,
          unit: fact.unit, currency: fact.currency, extractedBy, developmentId, status: 'UNVERIFIED'
        } })
        const excerpt = fact.evidenceExcerpt || null
        await tx.factEvidence.create({ data: {
          factId: row.id, articleVersionId,
          evidenceType: sourceType === 'OFFICIAL' ? 'OFFICIAL_ANNOUNCEMENT' : 'NEWS_ARTICLE',
          supports: null, excerpt
        } })
        created.push(await tx.fact.findUniqueOrThrow({ where: { id: row.id } }))
      }
      await tx.articleProcessingRun.create({ data: { articleVersionId, stage: 'FACT_EXTRACTION', status: 'COMPLETED', completedAt: new Date(), result: { provider: extractedBy, extracted: created.length } } })
      return created
    },
    async lock(id) {
      const [fact] = await tx.$queryRaw`SELECT revision FROM "Fact" WHERE id=${id} FOR UPDATE`
      return fact
    },
    async addEvidence({ factId, articleVersionId, evidenceType, excerpt, supports, expectedRevision }) {
      const [fact] = await tx.$queryRaw`SELECT revision FROM "Fact" WHERE id=${factId} FOR UPDATE`
      if (!fact) return null
      if (fact.revision !== expectedRevision) return { stale: true, revision: fact.revision }
      const version = await tx.articleVersion.findUnique({ where: { id: articleVersionId }, select: { id: true, title: true, content: true } })
      if (!version) return { missingVersion: true }
      const captured = [version.title, version.content].filter(Boolean).join('\n')
      if (excerpt && !captured.includes(excerpt)) return { invalidExcerpt: true }
      const evidence = await tx.factEvidence.create({ data: { factId, articleVersionId, evidenceType, excerpt: excerpt ?? null, supports } })
      const updated = await tx.fact.findUniqueOrThrow({ where: { id: factId } })
      return { evidence, fact: updated }
    },
    evidence(factId) {
      return tx.factEvidence.findMany({ where: { factId }, select: { id: true, supports: true } })
    },
    async recordReview({ factId, supportId, reason, expectedRevision, resolvedEvidenceIds, decision }) {
      const review = await tx.factReview.create({ data: {
        factId, supportId: supportId ?? null, revision: expectedRevision + 1, reviewer: 'HUMAN', decision, reason
      } })
      if (resolvedEvidenceIds.length) {
        await tx.factResolution.createMany({
          data: resolvedEvidenceIds.map(evidenceId => ({ factId, reviewId: review.id, evidenceId }))
        })
      }
      return tx.fact.findUniqueOrThrow({ where: { id: factId } })
    },
    async recordAutomatedReview({ factId, expectedRevision, confidence, reason, decision, assessments, resolvedEvidenceIds }) {
      const [fact] = await tx.$queryRaw`SELECT revision FROM "Fact" WHERE id=${factId} FOR UPDATE`
      if (!fact || fact.revision !== expectedRevision) return { stale: true }
      if (await tx.factReview.findFirst({ where: { factId, reviewer: 'AI', revision: fact.revision }, select: { id: true } })) return { skipped: true }
      const stored = []
      for (const assessment of assessments) {
        const evidence = await tx.factEvidence.create({ data: {
          factId, articleVersionId: assessment.articleVersionId, evidenceType: assessment.evidenceType,
          excerpt: assessment.excerpt, supports: assessment.supports, assessedBy: 'AI'
        } })
        stored.push(evidence)
      }
      const support = stored.find((_, index) => assessments[index].supports)
      const finalRevision = expectedRevision + stored.length
      const review = await tx.factReview.create({ data: {
        factId, supportId: decision === 'APPROVE' ? support?.id : null, revision: finalRevision + 1,
        reviewer: 'AI', decision, reason, confidence
      } })
      if (resolvedEvidenceIds.length) await tx.factResolution.createMany({ data: resolvedEvidenceIds.map(evidenceId => ({ factId, reviewId: review.id, evidenceId })) })
      return { fact: await tx.fact.findUniqueOrThrow({ where: { id: factId } }), decision, confidence }
    }
  }
}
