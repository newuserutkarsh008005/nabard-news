import { createHash } from 'node:crypto'
import { z } from 'zod'
import { DomainError, parseInput } from '../../common/errors/domain-error.js'

const readerKeySchema = z.string().uuid()
const feedbackSchema = z.strictObject({
  readerId: readerKeySchema,
  title: z.string().trim().min(3).max(240),
  url: z.union([z.literal(''), z.url().max(2000)]).optional().default(''),
  content: z.string().trim().min(20).max(8000),
  whyItMatters: z.string().trim().min(5).max(2000)
})
const ratingSchema = z.strictObject({ readerId: readerKeySchema, developmentId: z.string().trim().min(1).max(256), rating: z.int().min(1).max(5) })

const hashReaderId = id => createHash('sha256').update(id).digest('hex')
const dateKey = value => value ? new Date(value).toISOString().slice(0, 10) : 'Undated'

export function readerService({ dashboard, reports, repository, ai }) {
  const feedCache = new Map()
  const personalizedCache = new Map()
  const reviewCache = new Map()
  const reviewInFlight = new Map()
  const feedInFlight = new Map()
  const reportListCache = new Map()
  const reportDetailCache = new Map()
  async function cachedLoad(cache, key, ttl, load) {
    const entry = cache.get(key)
    if (entry?.expiresAt > Date.now()) return entry.value
    if (entry?.pending) return entry.pending
    const pending = Promise.resolve().then(load)
    cache.set(key, { pending, expiresAt: 0 })
    try {
      const value = await pending
      cache.set(key, { value, expiresAt: Date.now() + ttl })
      while (cache.size > 100) cache.delete(cache.keys().next().value)
      return value
    } catch (error) {
      if (cache.get(key)?.pending === pending) cache.delete(key)
      throw error
    }
  }
  async function rows(todayOnly = false) {
    const now = new Date()
    const istNow = new Date(now.getTime() + 330 * 60_000)
    const istMidnightUtc = Date.UTC(istNow.getUTCFullYear(), istNow.getUTCMonth(), istNow.getUTCDate()) - 330 * 60_000
    const since = todayOnly ? new Date(istMidnightUtc).toISOString() : null
    const until = todayOnly ? new Date(istMidnightUtc + 86_400_000).toISOString() : null
    const cacheKey = todayOnly ? `today:${new Date(istMidnightUtc).toISOString().slice(0, 10)}` : 'archive'
    const cached = feedCache.get(cacheKey)
    if (cached?.expiresAt > Date.now()) return cached.rows
    if (feedInFlight.has(cacheKey)) return feedInFlight.get(cacheKey)
    const pending = (async () => {
      const items = await dashboard.developments({ limit: todayOnly ? 100 : 40, status: 'ACTIVE', ...(todayOnly ? { since, until } : {}) })
      const mapped = items.flatMap(item => {
        const article = item.developmentArticle_development?.find(link => link.isPrimary)?.article ?? item.developmentArticle_development?.[0]?.article
        if (!article?.canonicalUrl) return []
        const publishedAt = article.publishedAt ?? item.firstReportedAt
        const age = Date.now() - new Date(publishedAt).getTime()
        if (!Number.isFinite(age) || (!todayOnly && age > 30 * 86400_000)) return []
        return [{
          id: item.id, title: article.title || item.title, description: item.summary || '',
          analysis: item.analystAnalysis || null, sourceUrl: article.canonicalUrl,
          source: article.source?.name || 'Source', publishedAt,
          relevanceScore: Number(item.relevanceScore ?? 0),
          category: item.isRegulatory ? 'regulatory' : item.primaryCategory?.slug || 'banking',
          categoryLabel: item.isRegulatory ? 'Regulatory' : item.primaryCategory?.name || 'BFSI',
          regulatory: Boolean(item.isRegulatory)
        }]
      })
      feedCache.set(cacheKey, { rows: mapped, expiresAt: Date.now() + (todayOnly ? 2 : 15) * 60_000 })
      return mapped
    })()
    feedInFlight.set(cacheKey, pending)
    try { return await pending } finally {
      if (feedInFlight.get(cacheKey) === pending) feedInFlight.delete(cacheKey)
    }
  }
  return {
    async feed(readerId, todayOnly = false) {
      const key = readerId ? hashReaderId(parseInput(readerKeySchema, readerId)) : null
      let stories = await rows(todayOnly)
      if (key) {
        const profileCacheKey = `${todayOnly ? 'today' : 'archive'}:${key}`
        const cached = personalizedCache.get(profileCacheKey)
        if (cached?.expiresAt > Date.now()) stories = cached.stories
        else {
          const feedback = await repository.preferences(key)
          const profile = {
            usefulStories: feedback.filter(item => item.type === 'UTILITY_RATING' && Number(item.rating) >= 4).slice(0, 12).map(item => `${item.development?.title || ''} ${item.development?.summary || ''} ${item.development?.primaryCategory?.slug || ''}`.slice(0, 600)),
            unhelpfulStories: feedback.filter(item => item.type === 'UTILITY_RATING' && Number(item.rating) <= 2).slice(0, 12).map(item => `${item.development?.title || ''} ${item.development?.summary || ''} ${item.development?.primaryCategory?.slug || ''}`.slice(0, 600)),
            requestedTopics: feedback.filter(item => item.type === 'NEWS_SUGGESTION').slice(0, 8).map(item => `${item.title || ''} ${item.whyItMatters || ''} ${(item.content || '').slice(0, 350)}`.slice(0, 700))
          }
          const ranked = ai && stories.length ? await ai.execute('readerRanking', {
            profile,
            stories: stories.map(story => ({ storyId: story.id, title: story.title, summary: story.description, category: story.categoryLabel, baseRelevance: story.relevanceScore }))
          }) : null
          const byId = new Map((ranked?.value?.rankings ?? []).map(item => [item.storyId, item]))
          stories = stories.map(story => {
            const match = byId.get(story.id)
            return { ...story, personalRelevanceScore: match?.fitScore ?? story.relevanceScore, personalizationReason: match?.reason ?? 'Ranked by BFSI relevance and recency.' }
          })
          personalizedCache.set(profileCacheKey, { stories, expiresAt: Date.now() + (todayOnly ? 2 : 10) * 60_000 })
          if (personalizedCache.size > 1000) for (const [reader, value] of personalizedCache) if (value.expiresAt <= Date.now()) personalizedCache.delete(reader)
        }
      } else stories = stories.map(story => ({ ...story, personalRelevanceScore: story.relevanceScore }))
      stories.sort((a, b) => b.personalRelevanceScore - a.personalRelevanceScore || new Date(b.publishedAt) - new Date(a.publishedAt))
      return stories.slice(0, 30)
    },
    async archive(readerId) {
      const stories = await this.feed(readerId, false)
      const grouped = new Map()
      for (const story of stories) {
        const day = dateKey(story.publishedAt)
        if (!grouped.has(day)) grouped.set(day, [])
        grouped.get(day).push(story)
      }
      return [...grouped.entries()].sort(([a], [b]) => b.localeCompare(a)).map(([date, items]) => ({ date, stories: items.sort((a, b) => new Date(b.publishedAt) - new Date(a.publishedAt)) }))
    },
    reports: {
      list: limit => cachedLoad(reportListCache, String(limit), 10 * 60_000, () => reports.list(limit)),
      get: id => cachedLoad(reportDetailCache, id, 24 * 60 * 60_000, () => reports.get(id))
    },
    async review(rawId) {
      const id = parseInput(z.string().trim().min(1).max(256), rawId)
      const cached = reviewCache.get(id)
      if (cached?.expiresAt > Date.now()) return cached.value
      if (cached) reviewCache.delete(id)
      const pending = reviewInFlight.get(id)
      if (pending) return pending
      const task = (async () => {
        const development = await dashboard.development(id)
        const link = development.developmentArticle_development?.find(item => item.isPrimary) ?? development.developmentArticle_development?.[0]
        const article = link?.article
        if (!article?.canonicalUrl) throw new DomainError('MISSING_RESOURCE')
        const verifiedFacts = (development.fact_development ?? []).filter(item => item.status === 'VERIFIED').map(item => item.statement)
        const version = article.articleVersion_article?.[0]
        const savedReview = version ? await repository.review(id, version.id) : null
        const permission = article.source?.contentPermission
        const sourceText = permission === 'FULL_CONTENT_ALLOWED'
          ? String(version?.content || '').slice(0, 12_000)
          : ['EXCERPTS_ONLY', 'FULL_CONTENT_ALLOWED'].includes(permission)
            ? String(version?.metadata?.description || article.description || '').slice(0, 2_000)
            : ''
        const story = {
          id: development.id, title: article.title || development.title, description: development.summary || '',
          source: article.source?.name || 'Source', sourceUrl: article.canonicalUrl,
          publishedAt: article.publishedAt || development.firstReportedAt,
          relevanceScore: Number(development.relevanceScore ?? 0), categoryLabel: development.isRegulatory ? 'Regulatory' : development.primaryCategory?.name || 'BFSI',
          analysis: development.analystAnalysis || null
        }
        const generated = savedReview ? null : await ai.execute('readerReview', { story: {
          title: story.title, summary: story.description, publisher: story.source,
          technicalAnalysis: story.analysis?.technicalAnalysis || '',
          financialAnalysis: story.analysis?.financialAnalysis || '',
          keySignals: story.analysis?.keySignals || [], verifiedFacts, sourceText
        } })
        const review = savedReview?.content ?? { ...generated.value, researchSources: generated.researchSources ?? [], researchFailureCode: generated.researchFailureCode ?? null, researchFailureMessage: generated.researchFailureMessage ?? null }
        if (generated && version) await repository.saveReview({ developmentId: id, articleVersionId: version.id, content: review, provider: generated.provider, model: generated.model ?? null })
        const value = { story, review, analysisProvider: savedReview?.provider ?? generated?.provider }
        reviewCache.set(id, { value, expiresAt: Date.now() + 6 * 60 * 60_000 })
        if (reviewCache.size > 500) {
          for (const [key, item] of reviewCache) if (item.expiresAt <= Date.now()) reviewCache.delete(key)
          while (reviewCache.size > 500) reviewCache.delete(reviewCache.keys().next().value)
        }
        return value
      })()
      reviewInFlight.set(id, task)
      try { return await task } finally {
        if (reviewInFlight.get(id) === task) reviewInFlight.delete(id)
      }
    },
    async rate(input) {
      const parsed = parseInput(ratingSchema, input)
      const key = hashReaderId(parsed.readerId)
      const result = await repository.rate({ readerKeyHash: key, developmentId: parsed.developmentId, rating: parsed.rating })
      personalizedCache.delete(`today:${key}`)
      personalizedCache.delete(`archive:${key}`)
      return result
    },
    async suggest(input) {
      const parsed = parseInput(feedbackSchema, input)
      const key = hashReaderId(parsed.readerId)
      const result = await repository.suggestion({ readerKeyHash: key, title: parsed.title, url: parsed.url || null, content: parsed.content, whyItMatters: parsed.whyItMatters })
      personalizedCache.delete(`today:${key}`)
      personalizedCache.delete(`archive:${key}`)
      return result
    }
  }
}
