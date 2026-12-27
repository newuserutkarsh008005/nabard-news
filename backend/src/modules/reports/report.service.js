import { z } from 'zod'
import { DomainError, parseInput } from '../../common/errors/domain-error.js'

const id = z.string().trim().min(1)
const memberInput = z.strictObject({
  articleVersionId: id,
  score: z.number().min(0).max(100).refine(value => Number(value.toFixed(2)) === value),
  factIds: z.array(id)
})

async function snapshot(repository, { articleVersionId, score, factIds }) {
  const { title, publisher, canonicalUrl, articleId } = await repository.version(articleVersionId)
  const facts = []
  for (const factId of factIds) {
    const result = await repository.citedFact(factId)
    if (!result?.rows.some(row => row.articleVersionId === articleVersionId)) throw new DomainError('MISSING_CITATION')
    facts.push({
      ...result.fact,
      evidence: result.rows.map(({ id, articleVersionId, supports, location }) => ({ id, articleVersionId, supports, location })),
      citations: result.rows.map(row => row.articleVersion.canonicalUrl)
    })
  }
  return {
    articleId, articleVersionId, relevanceScore: score,
    snapshot: { articleVersionId, title, publisher, url: canonicalUrl, score, facts }
  }
}

export function reportService(run, now = () => new Date()) {
  return {
    publish(revisionId, input) {
      const key = parseInput(id, revisionId)
      const members = parseInput(z.array(memberInput).min(1), input)
      return run(async repository => {
        const revision = await repository.lockRevision(key)
        if (!revision) throw new DomainError('MISSING_RESOURCE')
        if (revision.status !== 'READY') throw new DomainError('REVISION_NOT_READY')
        await repository.clear(key)
        for (const member of members) {
          const frozen = await snapshot(repository, member)
          await repository.add({ reportRevisionId: key, ...frozen })
        }
        return repository.publish(key, now())
      })
    }
  }
}
