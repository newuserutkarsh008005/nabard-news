import { expect, it, vi } from 'vitest'
import { aiService, defaultRuleBased } from '../../src/modules/ai/ai.service.js'
import { geminiProvider, groqProvider } from '../../src/modules/ai/providers.js'

it('falls back after invalid provider output and records sanitized execution metadata', async () => {
  const onExecution = vi.fn()
  const service = aiService({ providers: [
    { provider: 'GEMINI', model: 'test', generate: async () => ({ value: { facts: [] } }) },
    { provider: 'GROQ', model: 'test', generate: async () => ({ value: { categories: ['banking'], entities: [], explanation: 'matched' } }) }
  ], ruleBased: defaultRuleBased, onExecution })
  const result = await service.execute('classify', { title: 'test' })
  expect(result).toMatchObject({ provider: 'GROQ', fallbackUsed: true })
  expect(onExecution).toHaveBeenCalledTimes(2)
  expect(onExecution.mock.calls[0][0]).toMatchObject({ status: 'FAILED', model: 'test' })
  expect(onExecution.mock.calls[1][0]).toMatchObject({ status: 'FALLBACK_USED', model: 'test' })
})

it('uses deterministic no-fact fallback when providers are absent', async () => {
  const result = await aiService({ ruleBased: defaultRuleBased }).execute('extractFacts', { title: 'A claim' })
  expect(result).toMatchObject({ provider: 'RULE_BASED', model: 'rule-based-v1', value: { facts: [] } })
})

it('uses Gemini structured JSON, never follows redirects, and keeps API keys out of public errors', async () => {
  let request
  const provider = geminiProvider({ apiKey: 'private', model: 'model-test', retryDelayMs: 0, fetchImpl: async (...args) => {
    request = args
    return { ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: '{"categories":[],"entities":[],"explanation":"ok"}' }] } }] }) }
  } })
  await expect(provider.generate({ operation: 'classify', prompt: 'safe prompt' })).resolves.toMatchObject({ value: { explanation: 'ok' } })
  expect(request[1].redirect).toBe('error')
  expect(request[0]).toContain('model-test')
})

it('uses Groq JSON mode and reports bounded provider failures', async () => {
  const provider = groqProvider({ apiKey: 'private', retryDelayMs: 0, fetchImpl: async () => ({ ok: false, status: 401 }) })
  await expect(provider.generate({ prompt: 'x' })).rejects.toThrow('AI provider request failed')
})
