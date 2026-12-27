import { z } from 'zod'
import { pageFields } from '../../common/utils/pagination.js'

export const key = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(96)
export const identifier = z.string().trim().min(1).max(256)
export const status = z.enum(['ACTIVE', 'PAUSED', 'DISABLED'])
export const type = z.enum(['OFFICIAL', 'NEWS'])
export const permission = z.enum(['UNKNOWN', 'METADATA_ONLY', 'EXCERPTS_ONLY', 'FULL_CONTENT_ALLOWED'])

const controls = {
  status: status.optional(),
  pollingEnabled: z.boolean().optional(),
  priority: z.int().min(0).max(100).optional(),
  requestIntervalSec: z.int().min(1).max(2147483647).optional()
}

export const patch = z.strictObject(controls).refine(value => Object.values(value).some(v => v !== undefined))
export const registration = z.strictObject({
  name: z.string().trim().min(1).max(160),
  slug: key, adapterKey: key, type,
  baseUrl: z.url({ protocol: /^https$/ }).max(2048).refine(value => {
    if (!URL.canParse(value)) return false
    const url = new URL(value)
    return !url.username && !url.password && !url.search && !url.hash && !value.includes('\\')
  }),
  config: z.record(z.string(), z.json()).optional(),
  priority: controls.priority,
  requestIntervalSec: controls.requestIntervalSec
})
export const listQuery = z.strictObject({ ...pageFields, type: type.optional(), status: status.optional() })
export const historyQuery = z.strictObject(pageFields)
export const checkpoint = z.strictObject({
  cursor: z.string().min(1).max(4096).nullable().optional(),
  lastItemDate: z.date().optional()
}).refine(value => value.cursor !== undefined || value.lastItemDate !== undefined)

const count = z.int().min(0).max(2147483647).default(0)
export const completion = z.strictObject({
  status: z.enum(['COMPLETED', 'PARTIAL', 'FAILED', 'CANCELLED', 'SKIPPED']),
  discovered: count, inserted: count, duplicates: count, failed: count,
  failureCode: z.enum(['TIMEOUT', 'ACCESS_DENIED', 'RATE_LIMITED', 'INVALID_RESPONSE', 'ADAPTER_FAILURE']).optional(),
  checkpoint: checkpoint.optional()
}).refine(value => value.discovered >= value.inserted + value.duplicates + value.failed)
  .refine(value => value.status === 'COMPLETED' || !value.checkpoint)
  .refine(value => value.status !== 'COMPLETED' || (value.failed === 0 && !value.failureCode))
  .refine(value => !value.failureCode || ['FAILED', 'PARTIAL'].includes(value.status))
