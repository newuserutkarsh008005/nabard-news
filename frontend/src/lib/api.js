const API_URL = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '')

export class ApiError extends Error {
  constructor(message, { status, code, requestId, details } = {}) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.requestId = requestId
    this.details = details
  }
}

export async function api(path, { token, method = 'GET', body, signal, headers = {} } = {}) {
  const response = await fetch(`${API_URL}/api/v1${path}`, {
    method,
    signal,
    headers: {
      accept: 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
      ...headers
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {})
  })
  const requestId = response.headers.get('x-request-id')
  const contentType = response.headers.get('content-type') || ''
  if (!contentType.includes('application/json')) {
    if (!response.ok) throw new ApiError(`Request failed (${response.status})`, { status: response.status, requestId })
    throw new ApiError('The API returned an unexpected response.', { status: response.status, requestId })
  }
  const payload = await response.json()
  if (!response.ok || payload.success === false) {
    throw new ApiError(payload.error?.message || `Request failed (${response.status})`, {
      status: response.status,
      code: payload.error?.code,
      requestId: payload.meta?.requestId || requestId,
      details: payload.error?.details
    })
  }
  return payload.data
}

export const queryString = values => {
  const params = new URLSearchParams()
  Object.entries(values || {}).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') params.set(key, String(value))
  })
  const value = params.toString()
  return value ? `?${value}` : ''
}

export function unwrapList(data, preferredKey) {
  if (Array.isArray(data)) return data
  if (preferredKey && Array.isArray(data?.[preferredKey])) return data[preferredKey]
  if (Array.isArray(data?.items)) return data.items
  const list = Object.values(data || {}).find(Array.isArray)
  return list || []
}
