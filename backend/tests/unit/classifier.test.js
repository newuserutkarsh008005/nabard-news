import { expect, it } from 'vitest'
import { classifyCapture } from '../../src/modules/classification/classifier.js'
import { categories, entities, rules, ruleVersion } from '../../src/modules/classification/rules.js'

it.each([
  ['SBI increases fixed deposit rates for senior citizens', 'banking'],
  ['Pension fund assets expand', 'financial-services'],
  ['MPC minutes show a split vote on the repo rate', 'monetary-policy'],
  ['New KYC requirements for customers', 'regulation'],
  ['IRDAI revises life insurance guidelines', 'insurance'],
  ['SEBI changes redemption timelines for mutual funds', 'financial-markets'],
  ['NPCI publishes UPI transaction volumes', 'fintech'],
  ['NBFCs access long-term funding', 'nbfc'],
  ['Government releases revised GDP estimates', 'economy'],
  ['PMJDY accounts expand across districts', 'government-schemes'],
  ['भारतीय रिजर्व बैंक ने रेपो दर पर बयान दिया', 'monetary-policy'],
  ['ＲＢＩ： Deposit-insurance framework', 'regulation'],
  ['STATE BANK OF INDIA and SBI issue a statement', 'banking']
])('classifies %s as %s with evidence', (title, slug) => {
  const result = classifyCapture({ title })
  expect(result).toMatchObject({ isRelevant: true, ruleVersion, reasonCode: 'MATCHED' })
  expect(result.categories).toContainEqual(expect.objectContaining({ slug, name: categories[slug] }))
  expect(result.matches.some(match => match.slug === slug && match.field === 'title')).toBe(true)
  expect(result.explanation).toContain(categories[slug])
})

it('assigns multiple categories and canonical entity keys deterministically', () => {
  const input = { title: 'RBI and Reserve Bank of India issue digital lending guidelines for NBFCs',
    description: 'NPCI revises UPI rules for SBI' }
  const decision = classifyCapture(input)
  expect(decision).toEqual(classifyCapture(input))
  expect(decision.entityKeys).toEqual(['RBI', 'NPCI', 'SBI'])
  expect(decision.categories.map(label => label.slug)).toEqual(expect.arrayContaining(['banking','fintech','nbfc','regulation']))
  expect(decision.categories).toHaveLength(new Set(decision.categories.map(label => label.slug)).size)
  expect(decision).not.toHaveProperty('relevanceScore')
  expect(decision).not.toHaveProperty('verified')
})

it.each([
  ['SBI recruitment for junior associates', 'CAREERS'],
  ['RBI exam syllabus and admit card', 'CAREERS'],
  ['Sponsored content: apply now for insurance', 'PROMOTION'],
  ['Best stocks to buy in banking today', 'TRADING_TIP'],
  ['Floods damage homes along river banks', 'NON_FINANCIAL'],
  ['Blood bank seeks donors', 'NON_FINANCIAL'],
  ['Invitation for bids for ICICI Bank', 'SITE_NOTICE'],
  ['UPIsh and preSBI names', 'NO_SIGNAL'],
  ['Ministry of Finance hosts cultural evening', 'NO_SIGNAL'],
  ['Film festival begins in Mumbai', 'NO_SIGNAL'],
  ['A new government scheme for playgrounds', 'NO_SIGNAL']
])('explains exclusion of %s', (title, reasonCode) => {
  const decision = classifyCapture({ title })
  expect(decision).toMatchObject({ reasonCode, isRelevant: false, categories: [] })
  expect(decision.explanation).toBeTruthy()
})

it('retains the exclusion and override signals when they compete', () => {
  const title = 'Advisory on sponsored content'
  const result = classifyCapture({ title, officialRbi: true })
  expect(result).toMatchObject({
    officialOverride: true, isRelevant: true, excludedBy: 'PROMOTION', reasonCode: 'OFFICIAL_REGULATORY'
  })
  expect(result.categories[0].slug).toBe('regulation')
  expect(classifyCapture({ title }).isRelevant).toBe(false)
  expect(classifyCapture({ title: 'RBI recruitment notification', officialRbi: true }).isRelevant).toBe(false)
  expect(classifyCapture({ title: 'Tender notice for website maintenance', officialRbi: true }).isRelevant).toBe(false)
  expect(classifyCapture({ title: 'Inter-school sports tournament', officialRbi: true }).isRelevant).toBe(false)
})

it('avoids isolated footer mentions while detecting corroborating body signals', () => {
  const title = 'National bulletin'
  expect(classifyCapture({ title, content: 'See also: UPI.' }).isRelevant).toBe(false)
  expect(classifyCapture({ title, content: 'SEBI issues new guidelines on insurance products.' }).isRelevant).toBe(true)
  expect(classifyCapture({ title, content: 'x'.repeat(2400) + ' RBI issues guidelines for UPI' }).isRelevant).toBe(false)
  const result = classifyCapture({ title, description: 'Confidential synthetic marker about mutual funds' })
  expect(result.matches).toContainEqual(expect.objectContaining({ field: 'description', phrase: 'mutual funds' }))
  expect(JSON.stringify(result)).not.toContain('Confidential synthetic marker')
})

it('validates taxonomy, unique rule IDs and entity definitions', () => {
  expect(Object.keys(categories)).toHaveLength(10)
  expect(new Set(rules.map(row => row[0])).size).toBe(rules.length)
  expect(new Set(entities.map(row => row.key)).size).toBe(entities.length)
  for (const [, slug] of rules) expect(categories[slug]).toBeTruthy()
  for (const entity of entities) expect(categories[entity.category]).toBeTruthy()
})

it.each([{ title: '' }, { title: 1 }, { title: 'Fixture', publisher: 'rbi' }, { title: 'Title', content: 9 }])('rejects invalid input %o', row => {
  expect(() => classifyCapture(row)).toThrow('Invalid input')
})
