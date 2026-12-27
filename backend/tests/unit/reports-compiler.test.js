import { expect, it, vi } from 'vitest'
import { reportPeriod } from '../../src/modules/reports/period.js'
import { reportCompilerService } from '../../src/modules/reports/compiler.service.js'

it('uses previous IST calendar day and Monday-to-Sunday weekly periods', () => {
  const at = new Date('2026-12-28T02:30:00Z')
  expect(reportPeriod('DAILY', at)).toEqual({ type: 'DAILY', periodStart: '2026-12-27', periodEnd: '2026-12-27' })
  expect(reportPeriod('WEEKLY', at)).toEqual({ type: 'WEEKLY', periodStart: '2026-12-21', periodEnd: '2026-12-27' })
})

it('creates a ready snapshot with verified claims and article membership', async () => {
  const data = {
    id: 'd1', title: 'RBI policy update', summary: 'Short summary', isRegulatory: true, relevanceScore: 82,
    regulatoryUpdate_development: [{ authority: 'RBI', title: 'Lending direction', status: 'EFFECTIVE', officialDocumentUrl: 'https://rbi.org.in/doc', effectiveDate: new Date('2026-12-27T00:00:00Z') }],
    fact_development: [{ id: 'f1', statement: 'Rate changed by 25 bps', status: 'VERIFIED', numericValue: '25', unit: 'bps', factEvidence_fact: [{ id: 'e1', articleVersionId: 'v1', supports: true, location: null, articleVersion: { canonicalUrl: 'https://rbi.org.in/doc', publisher: 'RBI' } }] }],
    developmentArticle_development: [{ article: { id: 'a1', publishedAt: new Date('2026-12-27T00:00:00Z'), source: { name: 'RBI' }, articleVersion_article: [{ id: 'v1', title: 'RBI policy update', canonicalUrl: 'https://rbi.org.in/doc', publisher: 'RBI', articleCategory_articleVersion: [{ category: { slug: 'regulation' } }] }] } }]
  }
  const repo = {
    candidates: vi.fn(async () => [data]), identity: vi.fn(async () => ({ id: 'report1' })),
    nextRevision: vi.fn(async () => ({ id: 'revision1', revisionNumber: 1 })),
    saveDraft: vi.fn(async (id, title, summary, content, members) => ({ id, revisionNumber: 1, status: 'READY', saved: { title, summary, content, members } }))
  }
  const service = reportCompilerService({ write: work => work(repo), now: () => new Date('2026-12-28T02:30:00Z') })
  const result = await service.prepare('DAILY')
  expect(result).toMatchObject({ reportId: 'report1', revisionId: 'revision1', articleCount: 1, period: { periodStart: '2026-12-27' } })
  const call = repo.saveDraft.mock.calls[0]
  expect(call[4][0]).toMatchObject({ articleId: 'a1', articleVersionId: 'v1', relevanceScore: 82, snapshot: { title: 'RBI policy update', publisher: 'RBI', url: 'https://rbi.org.in/doc', score: 82, facts: [{ id: 'f1', evidence: [{ id: 'e1', articleVersionId: 'v1' }], citations: ['https://rbi.org.in/doc'] }] } })
})

it('generates analyst analysis outside the write transaction and includes it in the immutable report content', async () => {
  const repo = {
    candidates: vi.fn(async () => []), identity: vi.fn(async () => ({ id: 'report1' })),
    nextRevision: vi.fn(async () => ({ id: 'revision2', revisionNumber: 2 })),
    saveDraft: vi.fn(async (id, title, summary, content, members) => ({ id, revisionNumber: 2, status: 'READY', saved: { title, summary, content, members } }))
  }
  const calls = []
  const ai = { execute: vi.fn(async (operation, input) => {
    calls.push({ operation, input })
    return { value: { executiveSummary: 'Limited source coverage.', technicalAnalysis: 'No operational detail supplied.', financialAnalysis: 'No quantified impact supplied.', keySignals: [], limitations: ['One story in window.'] }, provider: 'GEMINI', model: 'fixture-model' }
  }) }
  const service = reportCompilerService({ read: work => work(repo), write: work => work(repo), ai, now: () => new Date('2026-12-28T02:30:00Z') })
  await service.prepare('DAILY')
  expect(ai.execute).toHaveBeenCalledWith('reportAnalysis', expect.objectContaining({ articleCount: 0, stories: [] }))
  expect(repo.saveDraft.mock.calls[0][2]).toBe('Limited source coverage.')
  expect(repo.saveDraft.mock.calls[0][3].analysis).toMatchObject({ technicalAnalysis: 'No operational detail supplied.' })
})
