import { z } from 'zod'
import { parseInput } from '../../common/errors/domain-error.js'
import { actions, categories, entities, exclusions, rules, ruleVersion } from './rules.js'

const optionalText = z.string().nullish()
const input = z.strictObject({
  title: z.string().trim().min(1).max(1024),
  description: optionalText, content: optionalText,
  officialRbi: z.boolean().default(false)
})

function normalize(value) {
  return ' ' + value.normalize('NFKC').toLowerCase().replace(/[\u200b\u2060\ufeff]/gu, '')
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim() + ' '
}

function contains(text, phrases) {
  return phrases.some(phrase => text.includes(' ' + phrase + ' '))
}

const topics = rules.map(([id, slug, phrases]) => ({ id, slug, phrases: phrases.split('|') }))
const negatives = exclusions.map(([code, terms]) => [code, terms.split('|')])
const officialActions = actions.split('|')
const ambiguousBank = ['river bank', 'river banks', 'food bank', 'blood bank', 'seed bank', 'question bank', 'data bank', 'vote bank']
const financialContext = ['bank', 'banks', 'lenders', 'lender', 'loans', 'credit', 'deposits', 'mortgage', 'deposit',
  'npa', 'npas', 'interest rates', 'lending', 'borrowers', 'atm', 'atms', 'बैंक']
const schemeContext = ['scheme', 'schemes', 'yojana', 'programme', 'योजना']
const institution = new Map(entities.map(entity => [entity.key, entity]))

function inspect(field, value) {
  const text = normalize(value)
  const matches = []
  const found = []
  function add(rule, slug, phrase) {
    matches.push({ rule, slug, field, ...(phrase && { phrase }) })
  }
  for (const topic of topics) {
    const phrase = topic.phrases.find(term => text.includes(' ' + term + ' '))
    if (phrase) add(topic.id, topic.slug, phrase)
  }
  for (const entity of entities) {
    if (!contains(text, entity.aliases)) continue
    found.push(entity.key)
    // A ministry name alone says nothing about the subject of a release.
    if (entity.key === 'FINMIN') continue
    add('entity.' + entity.key, entity.category)
  }
  const regulator = found.some(key => institution.get(key).entityType === 'REGULATOR')
  const bank = contains(text, financialContext) && !contains(text, ambiguousBank)
  const action = contains(text, officialActions)
  const credit = contains(text, ['loan', 'loans', 'deposits', 'lending', 'borrowers', 'npa', 'npas', 'mortgage'])
  const bankAction = contains(text, ['bank', 'banks', 'lender', 'lenders', 'बैंक']) &&
    contains(text, ['credit', 'interest rates', 'merger', 'merged', 'earnings', 'profits', 'profit', 'deposits',
      'regulator', 'deposit', 'liquidity', 'cuts', 'advances', 'npas', 'fraud', 'lending', 'q1', 'q2', 'q3', 'q4'])
  if (bank && (action || credit || bankAction)) {
    add('banking.context', 'banking')
  }
  if (action && (regulator || matches.some(hit => !['economy', 'government-schemes'].includes(hit.slug)))) add('regulation.action', 'regulation')
  if (contains(text, ['bank', 'banks', 'rbi']) && contains(text, ['rate cut', 'rate cuts', 'rate hike'])) {
    add('policy.bank-rate', 'monetary-policy')
  }
  if (matches.length && contains(text, schemeContext)) add('schemes.financial', 'government-schemes')
  if (contains(text, ['mpc meeting', 'mpc decision', 'mpc minutes', 'mpc resolution'])) add('policy.committee', 'monetary-policy')
  return { field, matches, found, action, regulator, text }
}

const reasons = {
  OFFICIAL_REGULATORY: 'An official RBI notice contains a regulatory action.',
  MATCHED: 'Financial-sector rules matched',
  NO_SIGNAL: 'No specific financial-sector signal in the permitted fields.',
  CAREERS: 'Recruitment or examination notice.',
  PROMOTION: 'Sponsored or promotional material.',
  TRADING_TIP: 'Trading recommendation rather than a sector development.',
  NON_FINANCIAL: 'Non-financial use of a term or routine calendar item.',
  SITE_NOTICE: 'Administrative or procurement notice.'
}

// Local, deterministic classification. Evidence stores rule IDs and field names, never article text.
export function classifyCapture(value) {
  const { title, description, content, officialRbi } = parseInput(input, value)
  const headline = inspect('title', title)
  const fields = [headline]
  if (description?.trim()) fields.push(inspect('description', description.slice(0, 500)))
  if (content?.trim()) fields.push(inspect('content', content.slice(0, 2400)))
  const excluded = negatives.find(([, phrases]) => contains(headline.text, phrases))?.[0]
  const override = officialRbi && headline.action && !['CAREERS', 'SITE_NOTICE'].includes(excluded)
  if (override) headline.matches.unshift({ rule: 'official.rbi.action', slug: 'regulation', field: 'title' })

  // Suppress incidental mentions in the body of unrelated stories. A strong headline or
  // excerpt can be supplemented by body tags. Body-only inclusion needs two signals.
  const lead = fields.find(row => row.field === 'content')
  const focal = fields.some(row => row.field !== 'content' && row.matches.length)
  const bodySupported = lead && (new Set(lead.matches.map(hit => hit.slug)).size >= 2 ||
    (lead.regulator && lead.action))
  const hits = fields.flatMap(row => row.matches)
  const included = Boolean(override || (!excluded && (focal || bodySupported)))
  const reasonCode = override ? 'OFFICIAL_REGULATORY' : excluded || (included ? 'MATCHED' : 'NO_SIGNAL')
  const grouped = new Map()
  if (included) {
    for (const { slug, field, rule } of hits) {
      if (!grouped.has(slug)) grouped.set(slug, [])
      grouped.get(slug).push(rule + '@' + field)
    }
  }
  const labels = [...grouped].map(([slug, evidence]) => ({
    slug, name: categories[slug], explanation: evidence.join(', ')
  }))
  const entityKeys = [...new Set(fields.flatMap(row => row.found))]
  return {
    ruleVersion, isRelevant: included, reasonCode,
    explanation: reasonCode === 'MATCHED' ? reasons.MATCHED + ': ' + labels.map(row => row.name).join(', ') : reasons[reasonCode],
    officialOverride: override, excludedBy: excluded ?? null,
    fields: fields.map(row => row.field), matches: hits, categories: labels, entityKeys
  }
}
