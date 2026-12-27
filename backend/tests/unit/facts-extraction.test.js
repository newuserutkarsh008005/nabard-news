import { expect, it, vi } from 'vitest'
import { factService } from '../../src/modules/facts/fact.service.js'
import { defaultRuleBased } from '../../src/modules/ai/ai.service.js'
import { factRepository } from '../../src/modules/facts/fact.repository.js'

it('stores extracted claims as unverified with exact version evidence and no model approval', async () => {
  const persisted = []
  const version = { id: 'v1', title: 'RBI changes repo rate', content: 'The Reserve Bank of India cut the repo rate by 25 basis points.', canonicalUrl: 'https://example.invalid/a' }
  const ai = { execute: async () => ({ provider: 'GEMINI', model: 'model-x', value: { facts: [
    { statement: 'RBI cut the repo rate by 25 basis points', subject: 'RBI', predicate: 'cut', objectValue: '25', numericValue: '25', unit: 'basis points', currency: null }
  ] } }) }
  const service = factService(async work => work({ persistExtracted: async (...args) => {
    persisted.push(args)
    return [{ id: 'f1', status: 'UNVERIFIED' }]
  } }), {
    read: async work => work({ extractionVersion: async () => version }), ai
  })
  await expect(service.extract('v1')).resolves.toMatchObject({ extracted: 1, provider: 'GEMINI' })
  expect(persisted[0][0]).toBe('v1')
  expect(persisted[0][1]).toBe('GEMINI')
  expect(persisted[0][2][0].evidenceExcerpt).toContain('25 basis points')
  expect(persisted[0][2][0]).not.toHaveProperty('supports', true)
})

it('uses no invented claims in final fallback', async () => {
  const { value } = await defaultRuleBased('extractFacts', { title: 'Anything' })
  expect(value).toEqual({ facts: [] })
})

it('attaches only exact excerpts to a captured version and preserves the evidence polarity', async () => {
  let received
  const service = factService(work => work({ addEvidence: async input => { received = input; return input.expectedRevision === 1 ? { stale: true } : { evidence: { id: 'e2' }, fact: { id: input.factId, status: input.supports ? 'SUPPORTED' : 'CONFLICTED', revision: 3 } } } }))
  await expect(service.addEvidence({ factId: 'f1', expectedRevision: 2, articleVersionId: 'v2', evidenceType: 'NEWS_ARTICLE', excerpt: 'Exact excerpt', supports: false })).resolves.toMatchObject({ fact: { status: 'CONFLICTED', revision: 3 } })
  expect(received).toMatchObject({ supports: false, articleVersionId: 'v2' })
  await expect(service.addEvidence({ factId: 'f1', expectedRevision: 1, articleVersionId: 'v2', evidenceType: 'NEWS_ARTICLE', supports: true })).rejects.toMatchObject({ code: 'STALE_FACT' })
})

it('queries fact extraction candidates through the singular Article relation filter', async () => {
  const findMany = vi.fn().mockResolvedValue([])
  await factRepository({ articleVersion: { findMany } }).pendingVersions(20)
  expect(findMany).toHaveBeenCalledWith(expect.objectContaining({
    where: {
      article: { is: { status: 'PROCESSED', duplicateOfId: null, developmentArticle_article: { some: {} } } },
      articleProcessingRun_articleVersion: { none: { stage: 'FACT_EXTRACTION', status: 'COMPLETED' } }
    }
  }))
})
