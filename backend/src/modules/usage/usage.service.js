import { z } from 'zod'
import { parseInput } from '../../common/errors/domain-error.js'

const id = z.string().trim().min(1)
export async function recordUsage(upsert, input) {
  const { provider, model, success, at } = parseInput(z.strictObject({
    provider: z.enum(['GEMINI','GROQ','RULE_BASED']), model: id, success: z.boolean(), at: z.date()
  }), input)
  const usageDate = new Date(at.toISOString().slice(0, 10) + 'T00:00:00Z')
  return upsert({ provider, model, success, usageDate })
}
