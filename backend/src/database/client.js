import prismaPackage from '@prisma/client'
import { PrismaPg } from '@prisma/adapter-pg'

const { PrismaClient } = prismaPackage

export function createDatabase(connectionString) {
  const adapter = new PrismaPg({
    connectionString, max: 3, connectionTimeoutMillis: 4000,
    idleTimeoutMillis: 10000, statement_timeout: 5000
  })
  const client = new PrismaClient({ adapter, log: [] })
  return {
    client,
    async probe() {
      await client.$queryRaw`SELECT 1 FROM "AppSetting" LIMIT 1`
    },
    close: () => client.$disconnect()
  }
}
