import { describe, expect, it, vi } from 'vitest'
import { articleService } from '../../src/modules/articles/article.service.js'
import { articleRepository } from '../../src/modules/articles/article.repository.js'
import { createServices } from '../../src/services.js'

const discoveredAt = new Date('2026-12-27T04:00:00.123Z')
const row = id => ({ id, discoveredAt, publishedAt: null, duplicateOfId: null, relevanceScore: null })

describe('article reads', () => {
  it('continues through tied timestamps with an exclusive ID boundary and one lookahead', async () => {
    const findMany = vi.fn().mockResolvedValueOnce([row('z'), row('y'), row('x')]).mockResolvedValueOnce([row('x')])
    const { articles } = createServices({ article: { findMany } })
    const first = await articles.list({ limit: '2', isRelevant: 'false', isDuplicate: false, sourceId: 's' })
    expect(first.items.map(item => item.id)).toEqual(['z', 'y'])
    expect(first.nextCursor).toEqual(expect.any(String))
    const second = await articles.list({ sourceId: 's', isDuplicate: 'false', isRelevant: false, cursor: first.nextCursor })
    expect(second.nextCursor).toBeNull()
    expect(second.items[0].id).toBe('x')
    expect(findMany.mock.calls[0][0]).toMatchObject({
      take: 3, orderBy: [{ discoveredAt: 'desc' }, { id: 'desc' }],
      where: { isRelevant: false, duplicateOfId: null, sourceId: 's' }
    })
    expect(findMany.mock.calls[1][0].where.OR).toEqual([
      { discoveredAt: { lt: discoveredAt } }, { discoveredAt, id: { lt: 'y' } }
    ])
    await expect(articles.list({ cursor: first.nextCursor, sourceId: 'other' })).rejects.toMatchObject({ code: 'INVALID_INPUT' })
    expect(findMany).toHaveBeenCalledTimes(2)
  })

  it('uses inclusive Kolkata calendar dates, including leap day', async () => {
    const list = vi.fn().mockResolvedValue([])
    const result = await articleService({ list }).list({ from: '2024-02-29', to: '2024-02-29' })
    expect(result).toEqual({ items: [], nextCursor: null })
    expect(list).toHaveBeenCalledWith(expect.objectContaining({
      take: 26, publishedAt: { gte: new Date('2024-02-28T18:30:00Z'), lt: new Date('2024-02-29T18:30:00Z') }
    }))
  })

  it.each([{ limit: '0' }, { limit: 101 }, { limit: 1.5 }, { cursor: 'bad!' }, { cursor: 'e30' },
    { cursor: 'bm90LWpzb24' }, { isRelevant: '0' }, { status: 'bogus' }, { q: '   ' },
    { from: '2025-02-29' }, { from: '2026-01-02', to: '2026-01-01' }, { orderBy: 'title' }
  ])('rejects invalid filters before storage %o', async input => {
    const list = vi.fn()
    await expect(articleService({ list }).list(input)).rejects.toMatchObject({ code: 'INVALID_INPUT' })
    expect(list).not.toHaveBeenCalled()
  })

  it('uses a bounded projection, literal title search, and version-scoped category filtering', async () => {
    const findMany = vi.fn().mockResolvedValue([])
    await articleService(articleRepository({ article: { findMany } })).list({
      q: '  5%_  ', categoryId: 'cat', isDuplicate: true, status: 'PROCESSED'
    })
    const { where, select } = findMany.mock.calls[0][0]
    expect(where).toEqual({
      title: { contains: '5\\%\\_', mode: 'insensitive' }, duplicateOfId: { not: null }, status: 'PROCESSED',
      articleVersion_article: { some: { articleCategory_articleVersion: { some: { categoryId: 'cat' } } } }
    })
    expect(select).not.toHaveProperty('description')
    expect(select).not.toHaveProperty('content')
  })

  it('serializes scores and dates and signals missing records', async () => {
    const findUnique = vi.fn().mockResolvedValueOnce({ ...row('a'), relevanceScore: { toString: () => '83.25' } })
      .mockResolvedValueOnce(null)
    const { articles } = createServices({ article: { findUnique } })
    expect(await articles.get('a')).toMatchObject({
      relevanceScore: '83.25', discoveredAt: discoveredAt.toISOString(), publishedAt: null, isDuplicate: false
    })
    await expect(articles.get('missing')).rejects.toMatchObject({ code: 'MISSING_RESOURCE' })
  })
})

it.each([true, false])('selects linked articles only when isDuplicate is %s', async isDuplicate => {
  const findMany = vi.fn().mockResolvedValue([])
  const services = createServices({ article: { findMany } })
  await services.articles.list({ isDuplicate })
  expect(findMany.mock.calls[0][0].where.duplicateOfId).toEqual(isDuplicate ? { not: null } : null)
  expect(findMany.mock.calls[0][0].select.duplicateOfId).toBe(true)
})
