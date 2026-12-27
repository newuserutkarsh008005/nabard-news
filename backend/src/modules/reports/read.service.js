import { z } from 'zod'
import { DomainError, parseInput } from '../../common/errors/domain-error.js'

export function reportReadService(repository) {
  return {
    list(limit = 30) { return repository.list(parseInput(z.int().min(1).max(100), limit)) },
    async get(id) {
      const key = parseInput(z.string().trim().min(1), id)
      const row = await repository.get(key)
      if (!row) throw new DomainError('MISSING_RESOURCE')
      return row
    }
  }
}
