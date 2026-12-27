const messages = {
  CLASSIFICATION_RESTRICTED: 'Classification requires permission to use the capture',
  CATEGORY_INACTIVE: 'Classification category is inactive',
  COLLECTION_FAILED: 'Collection failed',
  INVALID_INPUT: 'Invalid input',
  MISSING_RESOURCE: 'Resource not found',
  SOURCE_NOT_ELIGIBLE: 'Source is unavailable for polling',
  SOURCE_BUSY: 'Source already has an active run',
  SOURCE_THROTTLED: 'Source request interval has not elapsed',
  STALE_RUN: 'Run is no longer active',
  STALE_CHECKPOINT: 'Checkpoint would move backwards',
  STALE_FACT: 'Stale fact',
  UNRESOLVED_EVIDENCE: 'Missing support or unresolved evidence',
  MISSING_CITATION: 'Missing citation',
  REVISION_NOT_READY: 'Expected ready revision',
  WRITE_CONFLICT: 'Concurrent or duplicate write',
  DATABASE_UNAVAILABLE: 'Dependency unavailable',
  ARTICLE_ALREADY_CLUSTERED: 'Article already belongs to a development',
  OFFICIAL_EVIDENCE_REQUIRED: 'An official source capture is required',
  INVALID_REGULATORY_TRANSITION: 'Regulatory status transition is not allowed',
  PREDECESSOR_REQUIRED: 'Superseding update requires a predecessor',
  INVALID_PREDECESSOR: 'Invalid regulatory predecessor',
  REPORT_NOT_PUBLISHED: 'Report revision is not published',
  EMAIL_TRANSPORT_NOT_CONFIGURED: 'Email delivery is not configured',
  EVIDENCE_EXCERPT_MISMATCH: 'Evidence excerpt does not match the captured article version',
  REPORT_SNAPSHOT_INVALID: 'Report revision is missing its frozen article snapshots'
}

export class DomainError extends Error {
  constructor(code) {
    if (!Object.hasOwn(messages, code)) throw new TypeError('Unknown domain error')
    super(messages[code])
    this.code = code
  }
}

export function parseInput(schema, value) {
  const result = schema.safeParse(value)
  if (!result.success) throw new DomainError('INVALID_INPUT')
  return result.data
}
