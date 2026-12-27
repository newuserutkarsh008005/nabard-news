import { z } from 'zod'

const meta = z.strictObject({ timestamp: z.iso.datetime(), requestId: z.string().min(1) })

export function successResponse(schema) {
  const contract = z.strictObject({ success: z.literal(true), data: schema, meta })
  return (request, data) => contract.parse({
    success: true, data, meta: { timestamp: new Date().toISOString(), requestId: request.id }
  })
}

export const errorResponse = z.strictObject({
  success: z.literal(false),
  error: z.strictObject({ code: z.string(), message: z.string(), details: z.null() }),
  meta
})
