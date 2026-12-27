import { z } from 'zod'
import { parseInput } from '../../common/errors/domain-error.js'
import { defaultWeights } from '../ranking/score.js'

const settingInput = z.strictObject({ dailyDeliveryEnabled: z.boolean().optional(), weeklyDeliveryEnabled: z.boolean().optional() }).refine(value => Object.keys(value).length > 0)
const defaults = { dailyDeliveryEnabled: false, weeklyDeliveryEnabled: false }
const rankingSchema = z.strictObject({
  relevanceWeights: z.strictObject({ bfsirelevance: z.number().min(0).max(100), policyImportance: z.number().min(0).max(100), financialImpact: z.number().min(0).max(100), nationalImportance: z.number().min(0).max(100), recency: z.number().min(0).max(100) }),
  relevanceThreshold: z.number().min(0).max(100)
}).refine(value => Math.abs(Object.values(value.relevanceWeights).reduce((sum, item) => sum + item, 0) - 100) < 1e-9)

export function settingsService({ read, write }) {
  return {
    async getDelivery() {
      const rows = await read(repo => repo.getDelivery())
      return Object.fromEntries(Object.entries(defaults).map(([key, value]) => [key, rows.find(row => row.key === key)?.value ?? value]))
    },
    async setDelivery(input) {
      const values = parseInput(settingInput, input)
      await write(repo => repo.setDelivery(values))
      return this.getDelivery()
    },
    async getRanking() {
      const rows = await read(repo => repo.getRanking())
      return {
        relevanceWeights: rows.find(row => row.key === 'relevanceWeights')?.value ?? defaultWeights,
        relevanceThreshold: rows.find(row => row.key === 'relevanceThreshold')?.value ?? 60
      }
    },
    async setRanking(input) {
      const values = parseInput(rankingSchema, input)
      await write(repo => repo.setRanking(values))
      return values
    }
  }
}
