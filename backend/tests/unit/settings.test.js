import { expect, it, vi } from 'vitest'
import { settingsService } from '../../src/modules/settings/settings.service.js'

it('defaults daily and weekly delivery independently to disabled', async () => {
  const repo = { getDelivery: async () => [], setDelivery: vi.fn() }
  const service = settingsService({ read: work => work(repo), write: work => work(repo) })
  await expect(service.getDelivery()).resolves.toEqual({ dailyDeliveryEnabled: false, weeklyDeliveryEnabled: false })
})

it('writes only explicitly selected toggles', async () => {
  const values = new Map([['dailyDeliveryEnabled', false], ['weeklyDeliveryEnabled', false]])
  const repo = { getDelivery: async () => [...values].map(([key, value]) => ({ key, value })), setDelivery: async input => { for (const [key, value] of Object.entries(input)) values.set(key, value) } }
  const service = settingsService({ read: work => work(repo), write: work => work(repo) })
  await expect(service.setDelivery({ weeklyDeliveryEnabled: true })).resolves.toEqual({ dailyDeliveryEnabled: false, weeklyDeliveryEnabled: true })
})

it('rejects empty or unknown setting updates', async () => {
  const service = settingsService({ read: async () => [], write: async () => {} })
  await expect(service.setDelivery({})).rejects.toMatchObject({ code: 'INVALID_INPUT' })
  await expect(service.setDelivery({ monthlyDeliveryEnabled: true })).rejects.toMatchObject({ code: 'INVALID_INPUT' })
})

it('stores a validated scoring threshold and complete weight set', async () => {
  let ranking = []
  const repo = { getRanking: async () => ranking, setRanking: async input => { ranking = Object.entries(input).map(([key, value]) => ({ key, value })) } }
  const service = settingsService({ read: work => work(repo), write: work => work(repo) })
  const settings = { relevanceWeights: { bfsirelevance: 30, policyImportance: 25, financialImpact: 20, nationalImportance: 15, recency: 10 }, relevanceThreshold: 60 }
  await expect(service.setRanking(settings)).resolves.toEqual(settings)
  await expect(service.getRanking()).resolves.toEqual(settings)
  await expect(service.setRanking({ ...settings, relevanceThreshold: 101 })).rejects.toMatchObject({ code: 'INVALID_INPUT' })
})
