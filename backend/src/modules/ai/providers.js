import { z } from 'zod'

const outputSchema = z.record(z.string(), z.unknown())

function parseJson(text) {
  const value = JSON.parse(text)
  return outputSchema.parse(value)
}

async function requestJson(url, headers, body, fetchImpl, timeoutMs) {
  const response = await fetchImpl(url, {
    method: 'POST', headers, body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs), redirect: 'error'
  })
  if (!response.ok) {
    const error = new Error('AI provider request failed')
    error.retryable = response.status === 429 || response.status >= 500
    error.status = response.status
    throw error
  }
  return response.json()
}

async function boundedRequest(call, fetchImpl, retryDelayMs) {
  try { return await call() } catch (error) {
    if (!error.retryable || !retryDelayMs) throw error
    await new Promise(resolve => setTimeout(resolve, retryDelayMs))
    return call()
  }
}

export function geminiProvider({ apiKey, model = 'gemini-3.5-flash-lite', fetchImpl = fetch, timeoutMs = 12000, retryDelayMs = 250 }) {
  return {
    provider: 'GEMINI', model,
    async generate({ prompt, operation }) {
      if (!apiKey) throw new Error('AI provider not configured')
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`
      const data = await boundedRequest(() => requestJson(url, { 'content-type': 'application/json' }, {
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: 'application/json', temperature: 0 }
      }, fetchImpl, timeoutMs), fetchImpl, retryDelayMs)
      return { value: parseJson(data.candidates?.[0]?.content?.parts?.[0]?.text ?? ''), usage: data.usageMetadata ?? {} }
    }
  }
}

export function groqProvider({ apiKey, model = 'llama-3.3-70b-versatile', fetchImpl = fetch, timeoutMs = 12000, retryDelayMs = 250 }) {
  return {
    provider: 'GROQ', model,
    async generate({ prompt }) {
      if (!apiKey) throw new Error('AI provider not configured')
      const data = await boundedRequest(() => requestJson('https://api.groq.com/openai/v1/chat/completions', {
        authorization: `Bearer ${apiKey}`, 'content-type': 'application/json'
      }, {
        model, temperature: 0, response_format: { type: 'json_object' },
        messages: [{ role: 'system', content: 'Return only a JSON object matching the requested fields.' }, { role: 'user', content: prompt }]
      }, fetchImpl, timeoutMs), fetchImpl, retryDelayMs)
      return { value: parseJson(data.choices?.[0]?.message?.content ?? ''), usage: data.usage ?? {} }
    }
  }
}

export function providerFallbackError() { return new Error('No configured AI provider returned valid output') }
