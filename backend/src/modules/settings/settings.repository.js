export function settingsRepository(tx) {
  return {
    getRanking() {
      return tx.appSetting.findMany({ where: { key: { in: ['relevanceWeights', 'relevanceThreshold'] } }, select: { key: true, value: true } })
    },
    async setRanking(values) {
      const result = []
      for (const [key, value] of Object.entries(values)) result.push(await tx.appSetting.upsert({
        where: { key }, create: { key, value, description: 'Explainable development relevance scoring configuration' }, update: { value }
      }))
      return result
    },
    getDelivery() {
      return tx.appSetting.findMany({ where: { key: { in: ['dailyDeliveryEnabled', 'weeklyDeliveryEnabled'] } }, select: { key: true, value: true, updatedAt: true } })
    },
    async setDelivery(values) {
      const result = []
      for (const [key, enabled] of Object.entries(values)) result.push(await tx.appSetting.upsert({
        where: { key },
        create: { key, value: enabled, description: `Independent ${key.startsWith('daily') ? 'daily' : 'weekly'} report email delivery toggle` },
        update: { value: enabled }
      }))
      return result
    }
  }
}
