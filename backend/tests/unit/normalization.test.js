import { expect, it } from 'vitest'
import { canonicalUrl, bodyFingerprint, normalizeTitle, normalizeBatch } from '../../src/modules/normalization/normalize.js'
import { duplicateIndex } from '../../src/modules/normalization/match.js'
import { planBatch } from '../../src/modules/normalization/normalization.service.js'

const title = 'Reserve Bank raises the minimum liquidity requirement for domestic banks to 5.25% in April'
const day = new Date('2026-12-27T04:00:00Z')
const address = 'https://example.invalid/news?ref=123'
const story = {
  title, originalUrl: address, canonicalUrl: address, content: null, description: null, publishedAt: day,
  externalId: null, author: null
}
function plan(rows, existing = [], candidates = []) {
  return planBatch({
    sourceId: 'source', sourceRunId: 'run', publisher: 'Fixture',
    entries: normalizeBatch(rows, 'Fixture'), existing, candidates
  })
}
function existingRow(plan) {
  return { ...plan.added[0], articleVersion_article: [plan.versions[0]] }
}

it('removes tracking while retaining identity, encoded values and repeated keys', () => {
  const originalUrl = 'https://EXAMPLE.invalid:443/a/../news?utm_source=x&ref=123&x=%20&x=2&FBCLID=f#paragraph'
  expect(canonicalUrl(originalUrl)).toBe(address + '&x=%20&x=2')
  expect(canonicalUrl(address + '#/story/2')).toBe(address + '#/story/2')
  expect(canonicalUrl(address + '&utm_term=x&sig=abc')).toBe(address + '&utm_term=x&sig=abc')
  expect(canonicalUrl(address + '&ref=456')).not.toBe(address)
  expect(canonicalUrl(address + '&utm_content=x')).toBe(address)
  expect(canonicalUrl(canonicalUrl(originalUrl))).toBe(canonicalUrl(originalUrl))
})

it.each(['http://example.invalid/a', 'file:///test','https://user:pass@example.invalid/a'])('rejects unsafe input %s', url => {
  expect(() => canonicalUrl(url)).toThrow()
})

it('preserves meaningful signs and numbers while normalizing typography', () => {
  expect(normalizeTitle(' ＲＢＩ:  “Liquidity”\u00a0–  5.25% ')).toBe('rbi liquidity - 5.25%')
  expect(normalizeTitle('दरें  −5.25%')).not.toEqual(normalizeTitle('दरें  +5.25%'))
  expect(normalizeTitle('NBFC\u200b announcements')).toBe('nbfc announcements')
  expect(bodyFingerprint('One   two\nthree')).toEqual(bodyFingerprint('One two three'))
  expect(bodyFingerprint('   ')).toBeNull()
  expect(bodyFingerprint(null)).toBeNull()
})

it('stores the first original reference and skips tracking-only replays', () => {
  const originalUrl = address + '&utm_medium=feed#intro'
  const first = plan([{ ...story, originalUrl }, story])
  expect(first.added).toHaveLength(1)
  expect(first.added[0]).toMatchObject({ originalUrl, canonicalUrl: address, normalizedTitle: normalizeTitle(title), contentHash: null })
  expect(first.versions[0].metadata.originalUrl).toBe(originalUrl)
  expect(plan([story], [existingRow(first)])).toEqual({ added: [], changed: [], versions: [] })
})

it('appends corrections, handles reversions and keeps earlier evidence unchanged', () => {
  const first = plan([story])
  const before = structuredClone(first)
  const original = existingRow(first)
  const correction = { ...story, title: title.replace('5.25%', '6.50%') }
  const second = plan([correction], [original], [original])
  expect(second.added).toHaveLength(0)
  expect(second.changed[0]).toMatchObject({ id: original.id, data: { title: correction.title, duplicateOfId: null } })
  expect(second.versions[0]).toMatchObject({ versionNumber: 2, articleId: original.id, title: correction.title })
  const current = { ...original, ...second.changed[0].data, articleVersion_article: second.versions }
  expect(plan([correction], [current]).versions).toHaveLength(0)
  expect(plan([story], [current]).versions[0].versionNumber).toBe(3)
  expect(first).toEqual(before)
})

it('upgrades a Phase 5 tracking URL in place without manufacturing a correction', () => {
  const existing = existingRow(plan([story]))
  existing.canonicalUrl += '&utm_medium=feed'
  existing.normalizedTitle = title
  existing.articleVersion_article[0].metadata = { originalUrl: existing.canonicalUrl }
  const result = plan([story], [existing])
  expect(result.added).toEqual([])
  expect(result.changed[0].data.canonicalUrl).toBe(address)
  expect(result.versions).toEqual([])
})

it('retains independent links and capture IDs while pointing all copies to a single primary', () => {
  const first = plan([story])
  const primary = { ...first.added[0], sourceId: 'different-source' }
  const newer = plan([story, { ...story, title: 'Update: ' + title, originalUrl: 'https://example.invalid/copy' }], [], [primary])
  expect(newer.added.map(article => article.duplicateOfId)).toEqual([primary.id, primary.id])
  expect(new Set(newer.versions.map(version => version.articleId)).size).toBe(2)
  expect(newer.versions.map(v => v.metadata.match.reason)).toEqual(['EXACT_HEADLINE', 'NEAR_HEADLINE'])
  expect(newer.versions[0].metadata.sourceRunId).toBe('run')
})

it('does not match a duplicate to its sibling or itself', () => {
  const result = plan([story, { ...story, originalUrl: address + '&copy=2' }, { ...story, originalUrl: address + '&copy=3' }])
  const [first, second, third] = result.added
  expect(first.duplicateOfId).toBeNull()
  expect(second.duplicateOfId).toBe(first.id)
  expect(third.duplicateOfId).toBe(first.id)
})

it.each([
  { title: title.replace('5.25%', '5.50%') }, { title: title.replace('raises','cuts') },
  { title: title.replace('raises','does not raise') }, { title: title.replace('April','May') },
  { title: title.replace('domestic','foreign') }, { publishedAt: null }, { publishedAt: new Date(+day + 48 * 3600000 + 1) }
])('keeps distinct or uncertain updates separate %o', changes => {
  const primary = plan([story]).added[0]
  const copy = { ...story, ...changes, originalUrl: address + '&other=1' }
  expect(plan([copy], [], [primary]).added[0].duplicateOfId).toBeNull()
})

it('keeps short repeated bulletin names separate and ignores empty content', () => {
  const index = duplicateIndex()
  const row = normalizeBatch([{ ...story, title: 'Daily Update' }], 'Fixture')[0]
  index.add({ ...row, id: 'a' })
  expect(index.match(row)).toBeNull()
})

it('requires meaningful shared content and rejects contradictory figures', () => {
  const content = Array.from({ length: 40 }, (_, i) => 'fixtureword' + i).join(' ')
  const primary = plan([{ ...story, content }]).added[0]
  const revised = { ...story, title: 'Update: ' + title, content: content.replaceAll(' ', '   '), publishedAt: null }
  const linked = plan([revised], [], [primary])
  expect(linked.versions[0].metadata.match.reason).toBe('EXACT_CONTENT')
  expect(linked.versions[0].contentHash).toBe(primary.contentHash)
  expect(plan([{ ...revised, title: title.replace('5.25%', '5.60%') }], [], [primary]).added[0].duplicateOfId).toBeNull()
  expect(plan([{ ...story, content: content + ' correction' }], [], [primary]).added[0].duplicateOfId).toBeNull()
})

it('does not infer a body fingerprint from excerpts or a title', () => {
  const result = plan([{ ...story, description: 'Short permitted summary' }])
  expect(result.versions[0]).toMatchObject({ contentHash: null, content: null })
  expect(result.added[0].contentHash).toBeNull()
})

it('keeps reported ratios, rates and questions distinct', () => {
  expect(normalizeTitle('Bank sets ratio 2:5')).not.toEqual(normalizeTitle('Bank sets ratio 2 5'))
  expect(normalizeTitle('RBI changes repo rate?')).not.toEqual(normalizeTitle('RBI changes repo rate'))
})

it('releases prior links on a material correction and keeps them on attribution-only edits', () => {
  const primary = existingRow(plan([story]))
  expect(plan([{ ...story, title: title.replace('5.25%', '5.60%') }], [primary]).changed[0].invalidateLinks).toBe(true)
  expect(plan([{ ...story, author: 'Updated byline' }], [primary]).changed[0].invalidateLinks).toBe(false)
})

it('leaves a short headline separate even when it is shared across publishers', () => {
  const brief = { ...story, title: 'Policy update', content: 'This is a brief notice.' }
  const other = plan([brief]).added[0]
  expect(plan([brief], [], [other]).added[0].duplicateOfId).toBeNull()
})
