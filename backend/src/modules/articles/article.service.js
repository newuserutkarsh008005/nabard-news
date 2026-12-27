import { z } from 'zod'
import { DomainError, parseInput } from '../../common/errors/domain-error.js'
import { pageFields, pageRequest, pageResult } from '../../common/utils/pagination.js'
import { istRange } from '../../common/utils/ist.js'

const id = z.string().trim().min(1).max(256)
const flag = z.union([z.boolean(), z.stringbool({ truthy: ['true'], falsy: ['false'], case: 'sensitive' })])
const query = z.strictObject({
  ...pageFields,
  q: z.string().trim().min(1).max(200).optional(),
  sourceId: id.optional(),
  categoryId: id.optional(),
  status: z.enum(['DISCOVERED', 'EXTRACTED', 'NORMALIZED', 'PROCESSING', 'PROCESSED', 'REJECTED', 'FAILED']).optional(),
  isRelevant: flag.optional(),
  isDuplicate: flag.optional(),
  from: z.iso.date().optional(),
  to: z.iso.date().optional()
}).refine(({ from, to }) => !from || !to || from <= to)

function summary(row) {
  return {
    ...row,
    relevanceScore: row.relevanceScore?.toString() ?? null,
    discoveredAt: row.discoveredAt.toISOString(),
    publishedAt: row.publishedAt?.toISOString() ?? null,
    isDuplicate: row.duplicateOfId !== null
  }
}

export function articleService(repository) {
  return {
    async get(input) {
      const article = await repository.get(parseInput(id, input))
      if (!article) throw new DomainError('MISSING_RESOURCE')
      return summary(article)
    },
    async list(input = {}) {
      const page = pageRequest('articles-v1', parseInput(query, input))
      const { from, to, ...filters } = page.filters
      const rows = await repository.list({
        filters, publishedAt: istRange(from, to), after: page.after, take: page.limit + 1
      })
      const { items, nextCursor } = pageResult(rows, page, 'discoveredAt')
      return { items: items.map(summary), nextCursor }
    }
  }
}
