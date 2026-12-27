import { z } from 'zod'
import { DomainError, parseInput } from '../../common/errors/domain-error.js'
import { retentionPolicy } from '../sources/adapter-registry.js'
import { classifyCapture } from './classifier.js'
import { ruleVersion, entities } from './rules.js'

const identifier = z.string().trim().min(1).max(256)
const batchSize = z.int().min(1).max(100)

function rbiOrigin(address) {
  if (!URL.canParse(address)) return false
  const url = new URL(address)
  return url.protocol === 'https:' && !url.username && !url.password && !url.port
    && ['rbi.org.in', 'www.rbi.org.in'].includes(url.hostname)
}

export function classificationService({ read, write, now = () => new Date() }) {
  async function classify(input, pendingOnly = false) {
    const id = parseInput(identifier, input)
    return write(async repo => {
      const { source, article } = await repo.lock(id)
      if (pendingOnly && article.status !== 'NORMALIZED') return { articleId: id, skipped: true }
      const policy = retentionPolicy(source.permission)
      if (!policy.metadata) throw new DomainError('CLASSIFICATION_RESTRICTED')
      const version = await repo.latest(id, policy)
      const officialRbi = source.type === 'OFFICIAL' && source.adapterKey === 'rbi'
        && rbiOrigin(source.baseUrl) && rbiOrigin(version.canonicalUrl)
      const previous = await repo.previous(version.id)
      if (previous?.ruleVersion === ruleVersion && previous.permission === source.permission
        && previous.officialRbi === officialRbi && article.status !== 'NORMALIZED') {
        return { articleId: id, articleVersionId: version.id, reused: true, decision: previous }
      }
      const startedAt = now()
      const decision = {
        ...classifyCapture({
          title: version.title, description: policy.excerpts ? version.metadata?.description : null,
          content: policy.fullContent ? version.content : null, officialRbi
        }),
        permission: source.permission, officialRbi, versionNumber: version.versionNumber
      }
      await repo.assignCategories(version.id, ruleVersion, decision.categories)
      const mentions = entities.filter(entity => decision.entityKeys.includes(entity.key))
      await repo.replaceMentions(id, decision.isRelevant ? mentions : [])
      await repo.save(id, version.id, decision, startedAt, now())
      return { articleId: id, articleVersionId: version.id, reused: false, decision }
    })
  }

  return {
    classify: id => classify(id),
    async history(id, limit = 25) {
      const key = parseInput(identifier, id)
      const count = parseInput(batchSize, limit)
      return read(repo => repo.history(key, count))
    },
    async pending(limit = 25) {
      const size = parseInput(batchSize, limit)
      const rows = await read(repo => repo.pending(size))
      const totals = { selected: rows.length, included: 0, excluded: 0, skipped: 0, failed: [] }
      for (const { id } of rows) {
        try {
          const outcome = await classify(id, true)
          if (outcome.skipped) totals.skipped++
          else if (outcome.decision.isRelevant) totals.included++
          else totals.excluded++
        } catch (error) {
          if (!(error instanceof DomainError) || error.code === 'DATABASE_UNAVAILABLE') throw error
          totals.failed.push({ articleId: id, code: error.code })
        }
      }
      return totals
    }
  }
}
