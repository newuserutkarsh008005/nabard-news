import { randomUUID } from 'node:crypto'

export async function upsertUsage(client, { provider, model, success, usageDate }) {
  const ok = success ? 1 : 0
  const failed = success ? 0 : 1
  const [usage] = await client.$queryRaw`
    INSERT INTO "AIUsage"(id,provider,model,"usageDate","requestCount","successCount","failureCount")
    VALUES (${randomUUID()}, ${provider}::"AIProvider", ${model}, ${usageDate}::date, 1, ${ok}::int, ${failed}::int)
    ON CONFLICT (provider,model,"usageDate") DO UPDATE SET
      "requestCount"="AIUsage"."requestCount"+1,
      "successCount"="AIUsage"."successCount"+EXCLUDED."successCount",
      "failureCount"="AIUsage"."failureCount"+EXCLUDED."failureCount",
      "updatedAt"=clock_timestamp()
    RETURNING id,"requestCount","successCount","failureCount"`
  return usage
}
