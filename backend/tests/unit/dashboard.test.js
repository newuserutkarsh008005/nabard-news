import { expect, it, vi } from 'vitest'
import { dashboardService } from '../../src/modules/dashboard/dashboard.service.js'

it('validates and passes development filters and limits', async () => {
  const repository = { developments: vi.fn(async input => input) }
  const service = dashboardService(repository)
  await expect(service.developments({ limit: 10, status: 'ACTIVE' })).resolves.toEqual({ limit: 10, status: 'ACTIVE' })
  await expect(service.developments({ limit: 0 })).rejects.toMatchObject({ code: 'INVALID_INPUT' })
})

it('returns a not-found error for missing development details', async () => {
  const service = dashboardService({ development: async () => null })
  await expect(service.development('missing')).rejects.toMatchObject({ code: 'MISSING_RESOURCE' })
})

it('validates regulation and fact status filters before repository access', async () => {
  const repository = { regulations: vi.fn(async () => []), facts: vi.fn(async () => []) }
  const service = dashboardService(repository)
  await service.regulations({ status: 'DRAFT', limit: 10 })
  await service.facts({ status: 'VERIFIED', subject: 'RBI' })
  await expect(service.regulations({ status: 'UNKNOWN' })).rejects.toMatchObject({ code: 'INVALID_INPUT' })
  expect(repository.regulations).toHaveBeenCalledTimes(1)
})
