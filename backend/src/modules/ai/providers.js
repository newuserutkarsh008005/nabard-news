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
    // A 429 may indicate an exhausted token quota. An immediate retry cannot
    // replenish that quota and only adds another rejected request.
    error.retryable = response.status >= 500
    error.status = response.status
    const details = await response.json().catch(() => ({}))
    error.providerCode = details.error?.status || `HTTP_${response.status}`
    error.providerMessage = String(details.error?.message || '').slice(0, 300)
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
      let researchSources = []
      let finalPrompt = prompt
      if (operation === 'readerReview') {
        let story = {}
        try { story = JSON.parse(prompt.split('\n').at(-1))?.story ?? {} } catch {}
        const researchPrompt = [
          'Research this specific news story on the public web. Find reliable, independent sources that explain the event and its BFSI, regulatory, or economic context.',
          'Prioritize official institutions and primary documents, then established news publishers. Search the exact headline and named people, organizations, figures, and date.',
          'Return a concise research note with confirmed context, relevant definitions or mechanisms, practical consequences, and disagreements or uncertainty. Clearly distinguish what the headline itself says from details found elsewhere. Do not invent missing facts. Cite URLs through Google Search grounding.',
          'Original story captured by the app:', JSON.stringify({ title: story.title, summary: story.summary, publisher: story.publisher, publishedAt: story.publishedAt, category: story.categoryLabel, existingAnalysis: story.technicalAnalysis, sourceExcerpt: story.sourceText })
        ].join('\n\n')
        const grounded = await boundedRequest(() => requestJson(url, { 'content-type': 'application/json' }, {
          contents: [{ role: 'user', parts: [{ text: researchPrompt }] }],
          tools: [{ google_search: {} }],
          generationConfig: { temperature: 0.2 }
        }, fetchImpl, Math.max(timeoutMs, 45_000)), fetchImpl, retryDelayMs)
        const candidate = grounded.candidates?.[0]
        const researchText = candidate?.content?.parts?.map(part => part.text || '').join('\n').trim() || ''
        researchSources = (candidate?.groundingMetadata?.groundingChunks ?? [])
          .map(chunk => chunk.web)
          .filter(web => web?.uri && /^https:\/\//u.test(web.uri))
          .map(web => ({ title: String(web.title || new URL(web.uri).hostname).slice(0, 180), url: web.uri }))
          .filter((source, index, all) => all.findIndex(item => item.url === source.url) === index)
          .slice(0, 8)
        if (!researchText || !researchSources.length) {
          const error = new Error('Gemini returned no web-grounded research citations')
          error.providerCode = 'NO_GROUNDED_SOURCES'
          throw error
        }
        finalPrompt = `${prompt}\n\nIndependent web research (use only these findings as external context; cited URLs were returned by Google Search grounding):\n${JSON.stringify({ findings: researchText, sources: researchSources })}`
      }
      const data = await boundedRequest(() => requestJson(url, { 'content-type': 'application/json' }, {
        contents: [{ role: 'user', parts: [{ text: finalPrompt }] }],
        generationConfig: { responseMimeType: 'application/json', temperature: 0 }
      }, fetchImpl, timeoutMs), fetchImpl, retryDelayMs)
      return { value: parseJson(data.candidates?.[0]?.content?.parts?.[0]?.text ?? ''), usage: data.usageMetadata ?? {}, researchSources }
    }
  }
}

function groqResearchSources(response) {
  const sources = []
  const content = response?.choices?.[0]?.message?.content
  const text = typeof content === 'string' ? content : Array.isArray(content) ? content.map(part => part?.text || '').join('\n') : ''
  for (const match of text.matchAll(/\[([^\]]{2,180})\]\((https?:\/\/[^\s)]+)\)/gu)) {
    try { sources.push({ title: match[1].trim(), url: new URL(match[2]).href }) } catch {}
  }
  for (const match of text.matchAll(/https?:\/\/[^\s<>"')\]]+/gu)) {
    try {
      const url = new URL(match[0].replace(/[.,;!?]+$/u, ''))
      if (!sources.some(item => item.url === url.href)) sources.push({ title: url.hostname, url: url.href })
    } catch {}
  }
  const visit = (value, depth = 0) => {
    if (depth > 8 || value == null) return
    if (Array.isArray(value)) { for (const item of value) visit(item, depth + 1); return }
    if (typeof value !== 'object') return
    for (const [key, item] of Object.entries(value)) {
      if (typeof item === 'string' && /(?:url|uri|link)$/iu.test(key) && /^https:\/\//iu.test(item)) {
        try {
          const url = new URL(item)
          if (!sources.some(source => source.url === url.href)) sources.push({ title: String(value.title || value.name || url.hostname).slice(0, 180), url: url.href })
        } catch {}
      } else if (item && typeof item === 'object') visit(item, depth + 1)
    }
  }
  visit(response?.choices?.[0]?.message)
  visit(response?.citations)
  return sources.filter((source, index, all) => all.findIndex(item => item.url === source.url) === index).slice(0, 8)
}

export function groqProvider({ apiKey, model = 'openai/gpt-oss-120b', searchModel = 'openai/gpt-oss-20b', fetchImpl = fetch, timeoutMs = 12000, retryDelayMs = 250 }) {
  return {
    provider: 'GROQ', model,
    async generate({ prompt, operation }) {
      if (!apiKey) throw new Error('AI provider not configured')
      let researchSources = []
      let finalPrompt = prompt
      if (operation === 'readerReview') {
        let story = {}
        try { story = JSON.parse(prompt.split('\n').at(-1))?.story ?? {} } catch {}
        const researchPrompt = [
          'Search the web for reliable context about this specific India BFSI news story. Prioritize RBI or other official primary sources, then established financial publishers. Explain the relevant mechanism, definitions, evidence and any uncertainty.',
          'Return a concise research note, followed by a Sources list. Each source must be a markdown link with its exact full URL, and must be a page you actually found using browser search. Never invent a URL or claim.',
          JSON.stringify({ title: story.title, summary: story.summary, publisher: story.publisher, publishedAt: story.publishedAt, category: story.categoryLabel, capturedText: String(story.sourceText || '').slice(0, 5_000) })
        ].join('\n\n')
        const research = await boundedRequest(() => requestJson('https://api.groq.com/openai/v1/chat/completions', {
          authorization: `Bearer ${apiKey}`, 'content-type': 'application/json'
        }, {
          model: searchModel, temperature: 1, max_completion_tokens: 1_600, reasoning_effort: 'low',
          tool_choice: 'required', tools: [{ type: 'browser_search' }],
          messages: [{ role: 'user', content: researchPrompt }]
        }, fetchImpl, Math.max(timeoutMs, 60_000)), fetchImpl, retryDelayMs)
        const rawResearchText = research.choices?.[0]?.message?.content
        const researchText = typeof rawResearchText === 'string' ? rawResearchText.trim() : Array.isArray(rawResearchText) ? rawResearchText.map(part => part?.text || '').join('\n').trim() : ''
        researchSources = groqResearchSources(research)
        if (!researchText || !researchSources.length) {
          const error = new Error('Groq browser search returned no usable source URLs')
          error.providerCode = 'NO_GROQ_SEARCH_CITATIONS'
          throw error
        }
        finalPrompt = `${prompt}\n\nIndependent web research returned by Groq Browser Search (use these findings only as external context; source URLs were extracted from the browser-search response):\n${JSON.stringify({ findings: researchText, sources: researchSources })}`
      }
      const data = await boundedRequest(() => requestJson('https://api.groq.com/openai/v1/chat/completions', {
        authorization: `Bearer ${apiKey}`, 'content-type': 'application/json'
      }, {
        model, temperature: 0, response_format: { type: 'json_object' },
        messages: [{ role: 'system', content: 'Return only a JSON object matching the requested fields.' }, { role: 'user', content: finalPrompt }]
      }, fetchImpl, timeoutMs), fetchImpl, retryDelayMs)
      return { value: parseJson(data.choices?.[0]?.message?.content ?? ''), usage: data.usage ?? {}, researchSources }
    }
  }
}

export function providerFallbackError() { return new Error('No configured AI provider returned valid output') }
