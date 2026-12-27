import { z } from 'zod'
import { DomainError, parseInput } from '../../common/errors/domain-error.js'
import { key, type } from './source.schemas.js'

// Trusted code supplies exact publisher roots. Persisted configuration never selects a module path.
export function adapterRegistry(definitions = []) {
  const adapters = new Map()
  for (const definition of definitions) {
    const name = parseInput(key, definition.key)
    const sourceType = parseInput(type, definition.type)
    if (adapters.has(name) || typeof definition.collect !== 'function'
      || typeof definition.config?.safeParse !== 'function' || !Array.isArray(definition.baseUrls) || !definition.baseUrls.length) {
      throw new TypeError('Invalid or duplicate source adapter')
    }
    const roots = new Set(definition.baseUrls.map(value => {
      const url = new URL(value)
      if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) {
        throw new TypeError('Invalid adapter root')
      }
      return url.href
    }))
    adapters.set(name, { ...definition, type: sourceType, roots })
  }

  function resolve(source) {
    const adapter = adapters.get(source.adapterKey)
    if (!adapter || adapter.type !== source.type || !adapter.roots.has(new URL(source.baseUrl).href)) {
      throw new DomainError('INVALID_INPUT')
    }
    const config = parseInput(adapter.config, source.config ?? {})
    return { config: parseInput(z.json(), config), collect: adapter.collect }
  }

  return { resolve, keys: Object.freeze([...adapters.keys()]) }
}

export function retentionPolicy(permission) {
  return {
    metadata: ['METADATA_ONLY', 'EXCERPTS_ONLY', 'FULL_CONTENT_ALLOWED'].includes(permission),
    excerpts: ['EXCERPTS_ONLY', 'FULL_CONTENT_ALLOWED'].includes(permission),
    fullContent: permission === 'FULL_CONTENT_ALLOWED'
  }
}
