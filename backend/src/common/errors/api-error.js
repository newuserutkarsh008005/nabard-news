// Messages are public constants. Never forward exception text.
export class ApiError extends Error {
  constructor(status, code, message) {
    super(message)
    this.status = status
    this.code = code
  }
}
export class ValidationError extends ApiError {
  constructor() {
    super(400, 'VALIDATION_ERROR', 'Invalid request')
  }
}

export class UnauthorizedError extends ApiError {
  constructor() {
    super(401, 'UNAUTHORIZED', 'Authentication required')
  }
}

export class ForbiddenError extends ApiError {
  constructor() {
    super(403, 'FORBIDDEN', 'Access denied')
  }
}

export class NotFoundError extends ApiError {
  constructor() {
    super(404, 'NOT_FOUND', 'Resource not found')
  }
}

export class ConflictError extends ApiError {
  constructor() {
    super(409, 'CONFLICT', 'Resource conflict')
  }
}

export class RateLimitError extends ApiError {
  constructor() {
    super(429, 'RATE_LIMIT', 'Too many requests')
  }
}

export class InternalServerError extends ApiError {
  constructor() {
    super(500, 'INTERNAL_SERVER_ERROR', 'Internal server error')
  }
}
