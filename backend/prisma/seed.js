import { createDatabase } from '../src/database/client.js'

const url = new URL(process.env.DATABASE_URL)
if (process.env.NODE_ENV !== 'development' || !url.pathname.endsWith('_dev') ||
    !['localhost','127.0.0.1','[::1]'].includes(url.hostname) || url.search || url.hash) {
  throw new Error('Seed requires a local development database ending in _dev')
}
const db = createDatabase(url.href)
try {
  await db.client.$transaction(async tx => {
    for (const key of ['dailyDeliveryEnabled', 'weeklyDeliveryEnabled']) {
      await tx.appSetting.upsert({ where: { key }, update: {}, create: { key, value: false } })
    }
    await tx.source.upsert({
      where: { slug: 'synthetic-example' }, update: {},
      create: { name: 'Synthetic fixture', slug: 'synthetic-example', baseUrl: 'https://example.invalid',
        type: 'NEWS', adapterKey: 'fixture', pollingEnabled: false }
    })
  })
} catch {
  console.error('Development seed failed')
  process.exitCode = 1
} finally {
  await db.close()
}
