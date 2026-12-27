export function aiRepository(tx) {
  return {
    async record(entry) {
      await tx.aIExecution.create({ data: {
        provider: entry.provider, operation: entry.operation, model: entry.model,
        status: entry.status, latencyMs: entry.latencyMs ?? null, fallbackUsed: entry.fallbackUsed,
        inputTokens: Math.max(0, Math.trunc(entry.inputTokens ?? 0)), outputTokens: Math.max(0, Math.trunc(entry.outputTokens ?? 0)),
        requestHash: entry.requestHash, createdAt: entry.createdAt
      } })
      const usageDate = new Date(`${entry.createdAt.toISOString().slice(0, 10)}T00:00:00.000Z`)
      const inputTokens = BigInt(Math.max(0, Math.trunc(entry.inputTokens ?? 0)))
      const outputTokens = BigInt(Math.max(0, Math.trunc(entry.outputTokens ?? 0)))
      const success = entry.status !== 'FAILED' && entry.status !== 'TIMEOUT'
      return tx.aIUsage.upsert({
        where: { provider_model_usageDate: { provider: entry.provider, model: entry.model, usageDate } },
        create: { provider: entry.provider, model: entry.model, usageDate, requestCount: 1, successCount: success ? 1 : 0, failureCount: success ? 0 : 1, inputTokens, outputTokens },
        update: { requestCount: { increment: 1 }, successCount: { increment: success ? 1 : 0 }, failureCount: { increment: success ? 0 : 1 }, inputTokens: { increment: inputTokens }, outputTokens: { increment: outputTokens } }
      })
    }
  }
}
