import { normalizeBatch } from '../normalization/normalize.js'
import { z } from 'zod'
import { DomainError } from '../../common/errors/domain-error.js'
import { finishLocked } from '../sources/source.service.js'
import { articleInput } from './extract.js'
import { CollectionError } from './transport.js'

const batchSchema = z.strictObject({
  publisher: z.string().trim().min(1).max(160),
  articles: z.array(articleInput).max(500), failed: z.int().min(0).max(500)
}).refine(batch => batch.articles.length + batch.failed <= 500)

function retainedBatch(result, context) {
  const parsed = batchSchema.safeParse(result)
  if (!parsed.success) throw new CollectionError('INVALID_RESPONSE')
  const { articles } = parsed.data
  if (!context.retention.metadata) throw new CollectionError('ACCESS_DENIED')
  for (const row of articles) {
    if (!context.retention.excerpts) row.description = null
    if (row.description) row.description = Array.from(row.description).slice(0, 240).join('')
    if (!context.retention.fullContent) row.content = null
  }
  return parsed.data
}

export function collectionService({ sources, write, now = () => new Date() }) {
  return {
    async run(sourceId) {
      const { run, collect, context } = await sources.start(sourceId)
      try {
        const authorize = () => sources.assertActive(context.sourceId, run.id)
        const batch = retainedBatch(await collect(structuredClone(context), authorize), context)
        const { articles, publisher, failed } = batch
        const entries = normalizeBatch(articles, publisher)
        const discovered = articles.length + failed
        const status = failed === 0 ? 'COMPLETED' : articles.length ? 'PARTIAL' : 'FAILED'
        const dates = articles.map(row => row.publishedAt).filter(Boolean)
        if (context.checkpoint?.lastItemDate) dates.push(context.checkpoint.lastItemDate)
        const lastItemDate = dates.length ? new Date(Math.max(...dates)) : null
        return await write(async repo => {
          const source = await repo.lock(context.sourceId)
          const active = await repo.running(context.sourceId)
          if (active?.id !== run.id) throw new DomainError('STALE_RUN')
          const { inserted, revised, linked } = await repo.insertBatch(source.id, run.id, publisher, entries)
          return finishLocked(repo, active, source.id, {
            status, discovered, inserted, duplicates: articles.length - inserted - revised, failed,
            ...(failed && { failureCode: 'INVALID_RESPONSE' }),
            ...(status === 'COMPLETED' && lastItemDate && { checkpoint: { lastItemDate } })
          }, now, { normalization: { revised, linked } })
        })
      } catch (error) {
        if (error instanceof DomainError && error.code === 'STALE_RUN') throw error
        const failureCode = error instanceof CollectionError ? error.message : 'ADAPTER_FAILURE'
        const failed = await sources.finish(context.sourceId, run.id, { status: 'FAILED', failureCode })
        if (!(error instanceof CollectionError)) throw new DomainError('COLLECTION_FAILED')
        return failed
      }
    }
  }
}
