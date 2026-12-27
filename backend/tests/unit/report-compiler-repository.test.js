import { expect, it, vi } from 'vitest'
import { compilerRepository } from '../../src/modules/reports/compiler.repository.js'

it('filters duplicate articles using the Article duplicateOfId relation field', async () => {
  const findMany = vi.fn().mockResolvedValue([])
  await compilerRepository({ development: { findMany } }).candidates(new Date('2026-12-26T00:00:00Z'), new Date('2026-12-27T00:00:00Z'))
  const query = findMany.mock.calls[0][0]
  expect(query.where.developmentArticle_development.some.article).toMatchObject({ duplicateOfId: null })
  expect(query.select.developmentArticle_development.where.article).toMatchObject({ duplicateOfId: null })
})
