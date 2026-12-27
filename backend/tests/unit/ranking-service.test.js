import { expect, it, vi } from 'vitest'
import { rankingService } from '../../src/modules/ranking/ranking.service.js'

it('derives an official action override and records score through injected transaction', async () => {
  const row = {
    id: 'd1', isRegulatory: true, firstReportedAt: new Date('2026-12-26T00:00:00Z'),
    developmentArticle_development: [{ article: { publishedAt: new Date('2026-12-27T00:00:00Z'), articleVersion_article: [{ articleCategory_articleVersion: [{ category: { slug: 'regulation' } }] }], articleEntity_article: [{ entity: { normalizedName: 'reserve bank of india' } }] } }],
    fact_development: [], regulatoryUpdate_development: [{ status: 'EFFECTIVE' }]
  }
  const saveScore = vi.fn()
  const service = rankingService({ read: fn => fn({ development: async () => row }), write: fn => fn({ saveScore }), now: () => new Date('2026-12-27T01:00:00Z') })
  const result = await service.score('d1')
  expect(result).toMatchObject({ included: true, protectedInclusion: true })
  expect(saveScore).toHaveBeenCalledWith('d1', expect.objectContaining({ scoringVersion: 'bfsi-score-v1' }), expect.any(Date))
})
