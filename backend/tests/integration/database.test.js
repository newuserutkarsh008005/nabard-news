import { classificationRepository } from '../../src/modules/classification/classification.repository.js'
import { Prisma } from '@prisma/client'
import { sourceRepository } from '../../src/modules/sources/source.repository.js'
import { readFileSync, readdirSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { expect, it } from 'vitest'
import { buildApp } from '../../src/app.js'
import { financialValue } from '../../src/database/integrity.js'
import { readEnv } from '../../src/config/env.js'

it('applies both migrations and rejects direct integrity bypasses in isolated PostgreSQL', async () => {
  const db = new PGlite()
  try {
    const folder = new URL('../../prisma/migrations/', import.meta.url)
    for (const name of readdirSync(folder).filter(name => /^\d+_/.test(name)).sort()) {
      await db.exec(readFileSync(new URL(name + '/migration.sql', folder), 'utf8'))
    }
    await db.exec(readFileSync(new URL('./guards.sql', import.meta.url), 'utf8'))
    await db.exec(`INSERT INTO "Source"(id,name,slug,"baseUrl",type,"adapterKey",status,"pollingEnabled","contentPermission",priority)
      SELECT x,x,x,'https://example.invalid','NEWS','test','ACTIVE',true,'METADATA_ONLY',p
      FROM (VALUES ('first',100),('second',10),('blocked',80),('running',90),('limited',70)) AS fixture(x,p);
      UPDATE "Source" SET "contentPermission"='UNKNOWN' WHERE id='blocked';
      UPDATE "Source" SET "lastAttemptAt"='2026-12-26 23:59:01+00' WHERE id='limited';
      INSERT INTO "SourceRun"(id,"sourceId",status) VALUES ('active','running','RUNNING')`)
    const raw = {
      async $queryRaw(parts, ...params) {
        const query = Prisma.sql(parts, ...params)
        return (await db.query(query.text, query.values)).rows
      }
    }
    const repo = sourceRepository(raw)
    const locked = classificationRepository(raw)
    await db.exec(`INSERT INTO "Article"(id,"sourceId","canonicalUrl","originalUrl",title,"normalizedTitle",status)
      VALUES ('test-lock','first','https://example.invalid/news','https://example.invalid/news','Test','test','NORMALIZED')`)
    await db.transaction(async tx => {
      const data = await classificationRepository({
        async $queryRaw(parts, ...values) {
          const command = Prisma.sql(parts, ...values)
          return (await tx.query(command.text, command.values)).rows
        }
      }).lock('test-lock')
      expect(data).toMatchObject({
        source: { permission: 'METADATA_ONLY', adapterKey: 'test', type: 'NEWS' },
        article: { id: 'test-lock', status: 'NORMALIZED' }
      })
    })
    await expect(locked.lock('missing')).rejects.toMatchObject({ code: 'MISSING_RESOURCE' })
    const at = new Date('2026-12-27T00:00:00Z')
    expect(await repo.due(at, 10, ['test','fixture'])).toEqual([{ id: 'first' }, { id: 'second' }])
    expect(await repo.due(new Date(+at + 1000), 2, ['test'])).toEqual([{ id: 'first' }, { id: 'limited' }])
    expect(await repo.due(at, 1, ['other'])).toEqual([])
    await db.exec(`INSERT INTO "AppSetting"(id,key,value) VALUES
      ('d','dailyDeliveryEnabled','false'), ('w','weeklyDeliveryEnabled','false');
      UPDATE "AppSetting" SET value='true' WHERE id='d'`)
    expect((await db.query('SELECT value FROM "AppSetting" ORDER BY id')).rows).toEqual([{value:true},{value:false}])
    await expect(db.exec(`UPDATE "AppSetting" SET value='1' WHERE id='w'`)).rejects.toMatchObject({code:'23514'})
  } finally {
    await db.close()
  }
}, 20000)

it('rejects excess precision before PostgreSQL can round it', () => {
  expect(financialValue.parse('-9999999999999999.12345678')).toBe('-9999999999999999.12345678')
  for (const value of ['0.123456789', '10000000000000000', 1.1, 'NaN', '1e4']) {
    expect(financialValue.safeParse(value).success).toBe(false)
  }
})

it('hides configuration values in validation failures', () => {
  expect(() => readEnv({ NODE_ENV: 'production' })).toThrow(/DATABASE_URL/)
  expect(() => readEnv({ DATABASE_URL: 'postgresql://user:private@example.invalid/db?sslmode=disable' }))
    .toThrow(/^Invalid configuration fields: DATABASE_URL$/)
})

it('keeps liveness independent of dependency failures and disconnects once', async () => {
  let calls = 0
  let closed = 0
  const app = buildApp({
    env: { NODE_ENV: 'production', DATABASE_URL: 'postgresql://localhost/test', PRIVATE_ACCESS_TOKEN: 'test-private-token-0000000000000000', LOG_LEVEL: 'fatal' },
    databaseFactory: () => ({
      async probe() {
        if (++calls === 1) throw new Error('private-marker')
      },
      async close() { closed++ }
    })
  })
  try {
    expect(app.config).not.toHaveProperty('DATABASE_URL')
    expect((await app.inject('/api/v1/health/live')).statusCode).toBe(200)
    expect(calls).toBe(0)
    const failure = await app.inject('/api/v1/health/ready')
    expect(failure.statusCode).toBe(503)
    expect(failure.json().error).toEqual({code:'DATABASE_UNAVAILABLE',message:'Dependency unavailable',details:null})
    expect(failure.body).not.toContain('private-marker')
    expect((await app.inject('/api/v1/health/ready')).json().data.dependencies.status).toBe('ready')
  } finally {
    await app.close()
  }
  expect(closed).toBe(1)
})

it('retains explicit offline development readiness', async () => {
  const app = buildApp({env:{NODE_ENV:'test'}})
  try {
    expect((await app.inject('/api/v1/health/ready')).json().data.dependencies.status).toBe('not_configured')
  } finally {
    await app.close()
  }
})

it('runs the real Prisma failure path without disclosing connection credentials', async () => {
  const app = buildApp({
    env: { NODE_ENV: 'production', DATABASE_URL: 'postgresql://test:private-marker@127.0.0.1:1/fixture', PRIVATE_ACCESS_TOKEN: 'test-private-token-0000000000000000', LOG_LEVEL: 'fatal' }
  })
  try {
    const response = await app.inject('/api/v1/health/ready')
    expect(response.statusCode).toBe(503)
    expect(response.json().error.code).toBe('DATABASE_UNAVAILABLE')
    expect(response.body).not.toContain('private-marker')
    expect((await app.inject('/api/v1/health/live')).statusCode).toBe(200)
  } finally {
    await app.close()
  }
}, 10000)
