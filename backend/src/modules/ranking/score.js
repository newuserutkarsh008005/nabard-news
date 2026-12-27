import { z } from 'zod'

export const scoringVersion = 'bfsi-score-v1'
export const defaultWeights = Object.freeze({ bfsirelevance: 30, policyImportance: 25, financialImpact: 20, nationalImportance: 15, recency: 10 })
const factors = z.strictObject({
  bfsirelevance: z.number().min(0).max(100), policyImportance: z.number().min(0).max(100),
  financialImpact: z.number().min(0).max(100), nationalImportance: z.number().min(0).max(100), recency: z.number().min(0).max(100), officialAction: z.boolean().optional()
})

export function scoreDevelopment(input, weights = defaultWeights, threshold = 60) {
  const values = factors.parse(input)
  if (!Number.isFinite(threshold) || threshold < 0 || threshold > 100) throw new TypeError('Scoring threshold must be between 0 and 100')
  const keys = Object.keys(defaultWeights)
  const configured = Object.fromEntries(keys.map(key => [key, Number(weights[key])]))
  if (keys.some(key => !Number.isFinite(configured[key]) || configured[key] < 0) || Math.abs(Object.values(configured).reduce((a, b) => a + b, 0) - 100) > 1e-9) {
    throw new TypeError('Scoring weights must be nonnegative and sum to 100')
  }
  const components = Object.fromEntries(keys.map(key => [key, Math.round(values[key] * configured[key]) / 100]))
  const score = Math.round(Object.values(components).reduce((a, b) => a + b, 0) * 100) / 100
  const protectedInclusion = input.officialAction === true
  return {
    score, components, weights: configured, scoringVersion,
    included: score >= threshold || protectedInclusion,
    protectedInclusion,
    explanation: protectedInclusion
      ? `Official regulatory action included by rule; computed score ${score}/100.`
      : `Weighted deterministic score ${score}/100; threshold is ${threshold}/100.`
  }
}

export function recencyScore(date, now = new Date()) {
  if (!(date instanceof Date) || !Number.isFinite(+date)) return 0
  const ageHours = Math.max(0, (+now - +date) / 3600000)
  return Math.max(0, Math.min(100, Math.round(100 * Math.exp(-ageHours / (24 * 7)))))
}

export function factorSignals({ categories = [], isRegulatory = false, hasMaterialFigure = false, nationalEntities = 0, publishedAt, now = new Date(), officialAction = false }) {
  const categoryCount = new Set(categories).size
  const broadNational = categories.some(value => ['economy', 'government-schemes', 'monetary-policy'].includes(value))
  return {
    bfsirelevance: Math.min(100, categoryCount ? 65 + Math.min(categoryCount - 1, 3) * 10 : 0),
    policyImportance: isRegulatory ? 100 : categories.some(value => value === 'monetary-policy') ? 80 : 25,
    financialImpact: hasMaterialFigure ? 70 : categories.some(value => ['banking', 'financial-markets', 'insurance', 'nbfc'].includes(value)) ? 45 : 20,
    nationalImportance: Math.min(100, (broadNational ? 65 : 25) + Math.min(nationalEntities, 3) * 10),
    recency: recencyScore(publishedAt, now), officialAction
  }
}
