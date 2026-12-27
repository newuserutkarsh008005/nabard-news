import { createHash } from 'node:crypto'
import { z } from 'zod'
import { DomainError, parseInput } from '../errors/domain-error.js'

export const pageFields = {
  limit: z.union([z.number(), z.string().regex(/^[1-9]\d{0,2}$/).transform(Number)])
    .pipe(z.int().min(1).max(100)).default(25),
  cursor: z.string().max(1024).regex(/^[A-Za-z0-9_-]+$/).optional()
}

const position = z.strictObject({
  scope: z.string(), timestamp: z.iso.datetime({ precision: 3 }), id: z.string().min(1).max(256)
})

const nullablePosition = position.extend({ timestamp: position.shape.timestamp.nullable() })

// Filters come from a strict, flat schema. The digest binds the cursor to the query,
// while authorization must always be applied independently of cursor contents.
export function pageRequest(resource, { limit, cursor, ...filters }, { nullableTime = false } = {}) {
  const key = JSON.stringify([resource, Object.entries(filters).sort(([a], [b]) => a.localeCompare(b))])
  const scope = createHash('sha256').update(key).digest('base64url')
  let after
  if (cursor) {
    const bytes = Buffer.from(cursor, 'base64url')
    if (bytes.toString('base64url') !== cursor) throw new DomainError('INVALID_INPUT')
    let raw
    try {
      raw = JSON.parse(bytes.toString('utf8'))
    } catch {
      throw new DomainError('INVALID_INPUT')
    }
    const value = parseInput(nullableTime ? nullablePosition : position, raw)
    if (value.scope !== scope) throw new DomainError('INVALID_INPUT')
    after = { timestamp: value.timestamp === null ? null : new Date(value.timestamp), id: value.id }
  }
  return { filters, limit, after, scope, nullableTime }
}

export function pageResult(rows, { limit, scope, nullableTime }, timeField) {
  const items = rows.slice(0, limit)
  let nextCursor = null
  if (rows.length > limit) {
    const last = items.at(-1)
    const schema = nullableTime ? nullablePosition : position
    const value = schema.parse({ scope, timestamp: last[timeField]?.toISOString() ?? null, id: last.id })
    nextCursor = Buffer.from(JSON.stringify(value)).toString('base64url')
  }
  return { items, nextCursor }
}
