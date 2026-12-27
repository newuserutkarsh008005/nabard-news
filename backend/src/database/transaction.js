import prismaPackage from '@prisma/client'
import { DomainError } from '../common/errors/domain-error.js'

const { Prisma } = prismaPackage

export async function databaseCall(operation) {
  try {
    return await operation()
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === 'P2025') throw new DomainError('MISSING_RESOURCE')
      if (['P2002', 'P2003', 'P2034'].includes(error.code)) throw new DomainError('WRITE_CONFLICT')
      if (['P1001', 'P1002', 'P1017', 'P2024'].includes(error.code)) throw new DomainError('DATABASE_UNAVAILABLE')
    }
    throw error
  }
}

// Repositories built here use the same interactive transaction for every statement.
export function transaction(client, repository, operation, options) {
  return databaseCall(() => client.$transaction(tx => operation(repository(tx)), {
    maxWait: 15000, timeout: 30000, ...options
  }))
}
