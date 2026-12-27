# Phase 2 · BFSI REST API v1

Proposed for review. All paths below are relative to /api/v1. Private operations assume a trusted local environment while authentication is deferred. Only health is public. No registration or identity endpoints.

## Wire format

The approved JSON envelope applies to every endpoint. Success uses { "success": true, "data": ..., "meta": { "timestamp": "2026-12-27T00:00:00.000Z", "requestId": "req_1" } }. Return list items inside data and pagination information inside meta. IDs are opaque strings. Timestamps use UTC ISO 8601 with Z. Calendar dates use YYYY-MM-DD in IST. Decimal and bigint values travel as strings. Enums follow the supplied Prisma schema. Nullable fields use null. Reject unknown input fields. Return X-Request-Id on every response.

Lists accept limit (default 25, range 1–100) and opaque cursor bound to filters. Sort newest first by the indicated timestamp then descending ID. Date filters from and to are inclusive IST dates converted to a half-open UTC interval. Invalid filters or cursors return 400. Reads return 200. Missing resources return 404.

Example error (409)

    {"success":false,"error":{"code":"UNRESOLVED_CONFLICT","message":"Resolve contradictory evidence before approval.","details":null},"meta":{"timestamp":"2026-12-27T00:00:00.000Z","requestId":"req_1"}}

Other errors include 400 INVALID_INPUT, 409 STATE_CONFLICT or IDEMPOTENCY_CONFLICT, 422 INSUFFICIENT_EVIDENCE, 429 RATE_LIMITED with Retry-After, 500 INTERNAL_ERROR and 503 UNAVAILABLE. Exclude secrets, stack traces and raw provider responses.

## Reading intelligence

All routes here use GET. Braces denote required path parameters. Detail responses include list fields.

| Path | Filters and order | Data |
| --- | --- | --- |
| /health | single | name, version, environment, timestamp |
| /health/ready | single | applicationReady, dependencies.status |
| /health/live | single | alive |
| /dashboard | date (default today IST) | date, articleCount, developmentCount, conflictingFactCount, failedJobCount, latestDaily, latestWeekly. Counts use discovery, first report, fact creation and job creation respectively. Latest published report summaries are global or null. |
| /categories | active only, name ascending then ID | id, name, slug, parentId |
| /articles | q (title), sourceId, categoryId, status, isRelevant, isDuplicate, from/to on publishedAt, order by discoveredAt | id, title, canonicalUrl, sourceId, publishedAt, discoveredAt, status, categories, relevanceScore, isRelevant, isDuplicate |
| /articles/{id} | single | author, permitted description, duplicateOfId, relevanceReason, rejectionReason, developmentIds, processingRuns (stage, status, startedAt, completedAt) |
| /developments | q (title), isRegulatory, status, from/to on firstReportedAt | id, title, summary, primaryCategory, firstReportedAt, lastUpdatedAt, relevanceScore, status, isRegulatory |
| /developments/{id} | single | articles (articleId, title, canonicalUrl, isPrimary), factIds, regulatoryUpdateIds, entities (name, role) |
| /facts | developmentId, status, order by createdAt | id, developmentId, statement, numericValue, unit, currency, announcedAt, effectiveAt, status, updatedAt |
| /facts/{id} | single | evidence (id, articleId, articleVersionId, canonicalUrl, capturedAt, location, permitted excerpt, supports), reviews (decision, reviewer, reason, createdAt, resolvedEvidenceIds) |
| /regulations | authority, status, from/to on effectiveAt, order by createdAt | id, title, authority, referenceNumber, status, announcedAt, publishedAt, effectiveAt, officialDocumentUrl, createdAt |
| /regulations/{id} | single | summary, developmentId, sourceArticleId, approvedAt, notifiedAt, implementationAt, withdrawnAt, history (previousStatus, newStatus, changedAt, reason, sourceUrl) |

Search uses case-insensitive literal substring matching (1–200 trimmed characters). Combine filters with AND. Evidence supports true indicates support, false contradiction and null undetermined. Suppress restricted content in every response.

## Review

POST /facts/{id}/reviews returns 201 with the updated fact detail. Example body

    {"decision":"APPROVE","reason":"The corrected circular replaces the earlier figure.","resolvedEvidenceIds":["ev_2"],"expectedUpdatedAt":"2026-12-27T01:00:00.000Z"}

Require a FactReviewDecision, nonblank reason and expectedUpdatedAt. Default resolvedEvidenceIds to []. Reject unrelated IDs. Atomically check freshness, evidence and status, append the review and update the fact. Evidence changes must advance the fact timestamp. Stale writes return 409. APPROVE requires version-linked support and explicit resolution of every outstanding contradiction with a reason. Preserve contradictory evidence. REJECT sets REJECTED, MARK_CONFLICTING sets CONFLICTING and NEEDS_MORE_EVIDENCE retains open conflicts or sets UNVERIFIED. Derive reviewer server-side. AI cannot approve.

## Sources and settings

- GET /sources returns id, name, slug, type, status, pollingEnabled, priority, requestIntervalSec, contentPermission, lastAttemptAt and lastSuccessfulAt ordered by createdAt.
- GET /sources/{id}/runs returns id, status, startedAt, completedAt, discovered, inserted, duplicates and failed ordered by startedAt.
- PATCH /sources/{id} accepts a nonempty subset of status, pollingEnabled (boolean), priority (integer 0–100) and requestIntervalSec (positive integer). Return 200 with updated source. Only active polling-enabled sources run automatically. Adapter and URL configuration stays server-side.
- GET /settings returns the following object inside data. PATCH /settings accepts any nonempty subset of top-level keys. Replace scoring as a complete object. Validate integer weights totaling 100 and 0 <= relevant <= high <= 100. Persist supplied keys atomically in AppSetting and return 200 with full settings. Audit changes. Official inclusion rules take precedence over score.

Example settings

    {"dailyDeliveryEnabled":true,"weeklyDeliveryEnabled":false,"scoring":{"weights":{"bfsi":30,"policy":25,"impact":20,"national":15,"recency":10},"relevant":60,"high":80}}

## Reports and delivery

- GET /reports accepts type and from/to on periodEnd, ordered by periodEnd. Return id, type, periodStart, periodEnd, revisionNumber, title and publishedAt for the latest published revision of each report.
- GET /reports/{id} returns the latest published summary plus executiveSummary, sections and contentHash. Each section has title and items. Each item contains title, summary, facts (statement, status, citationIds) and citations (id, title, url, publishedAt). Read all displayed values from frozen snapshots.
- GET /reports/{id}/revisions lists published summaries by descending revisionNumber. GET /reports/{id}/revisions/{number} returns the corresponding published detail. Append /pdf to that detail path for application/pdf attachment. Return 404 for unpublished revisions and 503 if a published PDF is temporarily unavailable.
- GET /reports/{id}/revisions/{number}/deliveries returns outbox id, status, scheduledAt, sentAt and attempts (attemptNumber, status, messageId, startedAt, completedAt) ordered by outbox createdAt.

Periods include both endpoints. DAILY spans one day and WEEKLY spans Monday through Sunday. Preserve separate identities by type and period. Publication freezes membership and snapshots. Corrections append revisions. Pending policy approval, omit unverified impact claims from automatic inclusion and hold UNKNOWN deliveries for reconciliation.

## Jobs

- GET /jobs accepts jobType, status, trigger and from/to on createdAt. Return id, jobType, trigger, status, attemptCount, maxAttempts, createdAt, startedAt and completedAt.
- GET /jobs/{id} adds sanitized errorMessage and attempts (attemptNumber, status, startedAt, completedAt, errorMessage).
- POST /jobs requires Idempotency-Key (1–128 printable non-space ASCII characters). Accept one of the bodies below. Return 202 with the job summary and Location /api/v1/jobs/{id}. Persist a MANUAL queue entry for the GitHub Actions runner. Identical replays return 200 with the existing job. Reusing a key with different input returns 409.

        {"jobType":"SOURCE_INGESTION","sourceId":"src_1"}
        {"jobType":"REPORT_GENERATION","type":"DAILY","periodStart":"2026-12-26","periodEnd":"2026-12-26"}
        {"jobType":"EMAIL_DELIVERY","reportRevisionId":"rev_1"}
        {"jobType":"RECOVERY","jobExecutionId":"job_1"}

Omit sourceId for all active polling sources. Generation requires a completed valid period. Optional correctionOfRevisionId must identify the latest published revision of that period. Generation prepares a revision for scheduled publication. Delivery requires a published revision and enabled preference. Enforce duplicate prevention across different request keys. Recovery respects attempt limits and ambiguous delivery holds. API requests enqueue work only.

## Phase 3 mapping requirements

Add captured version references and conflict resolution records, enforce publication immutability and require AIUsage.model. Preserve existing tables. Confirm how queued manual work is picked up during automation design.
