import { DomainError } from '../common/errors/domain-error.js'
import { attachIds } from '../common/utils/request-id.js'
import { ApiError, InternalServerError, NotFoundError, ValidationError } from '../common/errors/api-error.js'
import { errorResponse } from '../common/schemas/response.js'

function publicError(error) {
  if (error instanceof DomainError) {
    if (error.code === 'COLLECTION_FAILED') return new InternalServerError()
    if (error.code === 'INVALID_INPUT') return new ValidationError()
    if (error.code === 'MISSING_RESOURCE') return new NotFoundError()
    if (error.code === 'SOURCE_THROTTLED') return new ApiError(429, error.code, error.message)
    if (error.code === 'DATABASE_UNAVAILABLE') return new ApiError(503, error.code, error.message)
    if (error.code === 'UNRESOLVED_EVIDENCE') return new ApiError(409, 'UNRESOLVED_CONFLICT', error.message)
    return new ApiError(409, error.code, error.message)
  }
  if (error instanceof ApiError && (error.status < 500 || error.status === 503)) return error
  if (error.validation) return new ValidationError()
  if (error.code?.startsWith?.('FST_ERR_CTP_')) {
    if (error.statusCode === 413) return new ApiError(413, 'PAYLOAD_TOO_LARGE', 'Payload too large')
    if (error.statusCode === 415) return new ApiError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Unsupported media type')
    if (error.statusCode === 400) return new ValidationError()
  }
  return new InternalServerError()
}

export function frameworkErrors(error, request, reply) {
  attachIds(request, reply)
  return handleError(error.statusCode === 400 ? new ValidationError() : error, request, reply)
}

export function registerErrors(app) {
  app.setNotFoundHandler(() => { throw new NotFoundError() })
  app.setErrorHandler(handleError)
}

function handleError(error, request, reply) {
  const failure = publicError(error)
  if (failure.status >= 500) {
    const causeCode = typeof error?.code === 'string' && /^[A-Z0-9_]{1,32}$/u.test(error.code) ? error.code : undefined
    const causeName = typeof error?.name === 'string' && /^[A-Za-z][A-Za-z0-9]{0,47}$/u.test(error.name) ? error.name : undefined
    request.log.error({ route: request.routeOptions?.url, requestId: request.id, code: failure.code, causeCode, causeName }, 'Unexpected request failure')
  }
  return reply.code(failure.status).send(errorResponse.parse({
    success: false,
    error: { code: failure.code, message: failure.message, details: null },
    meta: { timestamp: new Date().toISOString(), requestId: request.id }
  }))
}
