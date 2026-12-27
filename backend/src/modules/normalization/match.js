// Keep negation, named institutions, amounts, dates and direction words in their original order.
// Only a small set of editorial wrappers may vary in a near match.
const wrapper = /^(?:breaking|update|explained|exclusive|news alert)\s+(?:-\s+)?|\s+(?:-\s+)?(?:read more|details here|key takeaways)$/gu
const windowMs = 48 * 60 * 60 * 1000

const sensitive = /[+-]?\d+(?:[.,]\d+)*%?|\b(?:not|no|denies|rejects|approves|proposes|cuts|raises|hikes|withdraws|increases|decreases|draft|effective|unchanged)\b/gu

function signals(title) {
  return JSON.stringify(title.match(sensitive) ?? [])
}

function signature(title) {
  const core = title.replace(wrapper, '').trim()
  const terms = core.split(' ')
  if (core.length < 55 || new Set(terms).size < 9) return null
  return core
}

export function duplicateIndex() {
  const bodies = new Map()
  const headlines = new Map()

  function add(article) {
    if (article.duplicateOfId) return
    if (article.contentHash) {
      const key = article.contentHash + signals(article.normalizedTitle)
      if (!bodies.has(key)) bodies.set(key, article)
    }
    if (!article.publishedAt) return
    const key = signature(article.normalizedTitle)
    if (!key) return
    if (!headlines.has(key)) headlines.set(key, [])
    headlines.get(key).push(article)
  }

  function match(row) {
    const exact = row.contentHash && bodies.get(row.contentHash + signals(row.normalizedTitle))
    // Short boilerplate should never link unrelated articles.
    if (exact
      && row.content.length >= 240 && new Set(row.content.split(/\s+/u)).size >= 25) {
      return { id: exact.id, reason: 'EXACT_CONTENT' }
    }
    if (!row.publishedAt) return null
    const candidates = headlines.get(signature(row.normalizedTitle)) ?? []
    for (const candidate of candidates) {
      if (Math.abs(candidate.publishedAt - row.publishedAt) > windowMs) continue
      if (candidate.contentHash && row.contentHash && candidate.contentHash !== row.contentHash) continue
      return {
        id: candidate.id,
        reason: candidate.normalizedTitle === row.normalizedTitle ? 'EXACT_HEADLINE' : 'NEAR_HEADLINE'
      }
    }
    return null
  }

  return { add, match }
}
