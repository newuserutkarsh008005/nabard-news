import { expect, it } from 'vitest'
import { factorSignals, recencyScore, scoreDevelopment } from '../../src/modules/ranking/score.js'

it('computes explainable weighted score and deterministic threshold', () => {
  const result = scoreDevelopment({ bfsirelevance: 100, policyImportance: 80, financialImpact: 50, nationalImportance: 50, recency: 100 })
  expect(result).toMatchObject({ score: 77.5, included: true, protectedInclusion: false })
  expect(result.components).toEqual({ bfsirelevance: 30, policyImportance: 20, financialImpact: 10, nationalImportance: 7.5, recency: 10 })
})

it('protects official regulatory actions below threshold and keeps draft inclusion unforced', () => {
  expect(scoreDevelopment({ bfsirelevance: 0, policyImportance: 0, financialImpact: 0, nationalImportance: 0, recency: 0, officialAction: true })).toMatchObject({ score: 0, included: true, protectedInclusion: true })
  expect(scoreDevelopment({ bfsirelevance: 0, policyImportance: 0, financialImpact: 0, nationalImportance: 0, recency: 0 })).toMatchObject({ included: false })
})

it('has a bounded recency curve and deterministic initial factors', () => {
  const now = new Date('2026-12-27T00:00:00Z')
  expect(recencyScore(now, now)).toBe(100)
  expect(recencyScore(new Date('2020-01-01T00:00:00Z'), now)).toBe(0)
  expect(factorSignals({ categories: ['monetary-policy'], isRegulatory: true, hasMaterialFigure: true, nationalEntities: 3, publishedAt: now, now })).toMatchObject({ bfsirelevance: 65, policyImportance: 100, recency: 100 })
})

it('rejects invalid scoring weight configurations', () => {
  expect(() => scoreDevelopment({ bfsirelevance: 0, policyImportance: 0, financialImpact: 0, nationalImportance: 0, recency: 0 }, { bfsirelevance: 100, policyImportance: 0, financialImpact: 0, nationalImportance: 0, recency: 0 })).not.toThrow()
  expect(() => scoreDevelopment({ bfsirelevance: 0, policyImportance: 0, financialImpact: 0, nationalImportance: 0, recency: 0 }, { bfsirelevance: 0, policyImportance: 0, financialImpact: 0, nationalImportance: 0, recency: 0 })).toThrow()
})

it('uses a configurable inclusion threshold', () => {
  const factors = { bfsirelevance: 100, policyImportance: 0, financialImpact: 0, nationalImportance: 0, recency: 0 }
  expect(scoreDevelopment(factors, undefined, 31).included).toBe(false)
  expect(scoreDevelopment(factors, undefined, 30).included).toBe(true)
})
