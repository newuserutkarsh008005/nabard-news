# BFSI Intelligence backend · Foundation

[Backend phase log](../docs/backend-phase-log.md) tracks all 16 phases, approvals, verification results and remaining work.

Use Node 22.12+ on the 22 line or Node 24 LTS and npm. Run from backend.

    npm ci
    npm run db:generate
    cp -n .env.example .env
    npm run dev

The local file is optional. Process variables take precedence. npm start runs the launcher without watch mode. For production set NODE_ENV=production and remove any development LOG_LEVEL override. Plain ESM runs directly without compilation. SIGTERM and SIGINT call Fastify close.

| Variable | Allowed | Default |
| --- | --- | --- |
| NODE_ENV | development, test, production | development |
| HOST | localhost or IP literal | 127.0.0.1 |
| PORT | integer 1–65535 | 3000 |
| LOG_LEVEL | trace, debug, info, warn, error, fatal | debug in development, warn in test, info in production |

Configuration errors identify fields only. Keep secrets outside source control. Local offline development and embedded tests require no credentials.

## Verification

Run npm test for all Vitest suites. Use npm test -- tests/unit or npm test -- tests/integration to select a suite. Tests use injection and a native Node subprocess. No external services needed.

    curl -i http://127.0.0.1:3000/api/v1/health
    curl -i http://127.0.0.1:3000/api/v1/health/ready
    curl -i http://127.0.0.1:3000/api/v1/health/live

GET health returns name, version, environment and UTC timestamp. Ready reports applicationReady after startup and dependencies.status of ready with a reachable database or not_configured in offline development. Live returns alive. All three return 200 during normal operation and reject query parameters.

## HTTP contract

    {"success":true,"data":{"alive":true},"meta":{"timestamp":"2026-12-27T00:00:00.000Z","requestId":"r1"}}
    {"success":false,"error":{"code":"NOT_FOUND","message":"Resource not found","details":null},"meta":{"timestamp":"2026-12-27T00:00:00.000Z","requestId":"r2"}}

All current and future JSON endpoints use the envelopes above. Success requires success=true, data and meta. Failure requires success=false, error.code, error.message, error.details and meta. Phase 1 uses null for details. Both forms require a UTC ISO 8601 meta.timestamp and meta.requestId matching X-Request-Id. Zod validates outgoing envelopes. X-Request-Id and X-Correlation-Id accept 1–96 ASCII letters, digits, underscores or hyphens. Invalid or absent IDs fall back to a UUID for request ID and the request ID for correlation. Use opaque identifiers because logs include both.

Throw typed errors from src/common/errors/api-error.js. Mappings include 400 validation, 401 unauthorized, 403 forbidden, 404 missing resource, 409 conflict, 429 rate limit and 500 internal error. Only use public constant messages. Unexpected failures log the request identifier and route with a generic message. Avoid logging bodies, raw URLs and exceptions.

## Integration boundary

Import buildApp from src/app.js and await app.ready() for in-process use. Close owned instances with await app.close(). Only src/server.js binds sockets and installs signal handlers. The health controller handles HTTP and Zod schemas. The service returns application state. Environment and logger configuration live in config and infrastructure. Vercel adapter and runtime validation remain pending.

Authentication, sessions, rate enforcement, ingestion, intelligence processing, reports, PDF, email, scheduling, GitHub Actions and frontend integration are deferred.

## Phase 1 verification record

On Node 22.24.0, npm ci --offline --no-audit and npm ls --all passed. All 30 tests passed with npm test. Native ESM production initialization, injected GET probes and app.close() passed. Invalid startup exited with status 1. Production tests checked sanitized errors and logs. Keep integration cases sequential because each file reuses a fixture variable and disposes its instance after each case.

The sandbox denied a loopback bind with EPERM. Live HTTP, SIGINT/SIGTERM draining and Vercel execution remain unverified. Shutdown awaits Fastify close without a forced timeout. Registry DNS prevented npm audit --omit=dev. Lockfile integrity checks do not establish vulnerability status.

Readiness tracks application lifecycle only. Dependencies are unconfigured. Correlation ID travels in the response header and logs. Send opaque, non-sensitive IDs because valid caller IDs are echoed. Framework URL errors can occur before normal request hooks. Use the shared identifier helper in both paths.

## Backend Phase 2 · PostgreSQL

Use Node 22.12+ on the 22 line or Node 24 LTS. Install with npm ci, then run npm run db:validate and npm run db:generate. Generate again after schema changes and before pruning build dependencies. Prisma config is JavaScript. Prisma 7 reads the migration URL from prisma.config.js. The API creates one PrismaPg-backed client per application with a maximum of three pool connections. Reuse the application across requests and close once at shutdown. The launcher never applies migrations.

| Variable | Scope |
| --- | --- |
| DATABASE_URL | Runtime. Required in production. Use the restricted Neon pooled connection with sslmode=verify-full. For local development use a local PostgreSQL URL. Leave the variable unset for offline tests. |
| DIRECT_URL | Separate direct migration credential, supplied to the CLI only. Use the intended isolated database or branch. |
| TEST_DATABASE_URL | Opt-in local PostgreSQL integration. Only loopback URLs with a simple database name ending in _test and no query parameters are accepted. |

Keep URLs in a private environment. Exclude credentials from screenshots, commands in history, output shared with others and browser variables. Set database timezone to UTC. Date-only report boundaries represent inclusive Asia/Kolkata dates. Usage buckets use UTC.

### Migration procedure

1. Inspect the target with a read-only credential. Check current_database(), current_schema(), pg_catalog.pg_tables for application tables and any _prisma_migrations history. The two migrations assume a fresh application schema. If there are existing tables, stop and reconcile their keys, retained versions, approvals, mandatory models and published snapshots before any baseline. Preserve a tested backup before changes to existing data.
2. Review both migration.sql files in order. The first establishes the Prisma schema. The second adds checks, a partial index, composite foreign keys and trigger functions. Preserve the SQL guards in future migration reviews. Use a fresh disposable database first. Avoid db push because it omits the custom guards.
3. With the direct URL set in the migration environment, run npm run db:deploy. Check the migration history and rerun the tests on an isolated target. If deployment fails, inspect transaction state and migration history before retrying. Resolve a failed migration only after checking what committed. Apply forward corrections in new migrations.
4. Give runtime a separate non-owner role with schema usage and only needed table privileges. Withhold DDL, TRUNCATE, trigger management and elevated role membership. Limit approval writes to a trusted manual review process. The HUMAN marker records a decision and depends on access control for reviewer authenticity. Phase 2 exposes no review endpoint.
5. Check GET /api/v1/health/ready with the runtime role. A configured instance probes AppSetting. Probe failure returns 503 DATABASE_UNAVAILABLE with sanitized details. Liveness stays independent. Local development and tests can omit the URL and report not_configured.

### Local data and verification

npm run db:seed is opt-in for NODE_ENV=development and a local DATABASE_URL ending in _dev. It adds a synthetic paused source and initializes missing daily and weekly delivery flags to false. Repeating it preserves existing settings. Use a fresh development database for disabled defaults.

npm test applies the actual migration SQL in an ephemeral PGlite instance and runs tests/integration/guards.sql. PGlite is test-only. The production adapter targets PostgreSQL. The embedded run checks triggers and constraints with a single connection.

For multi-connection checks, provision an empty disposable local database ending in _test. Point DIRECT_URL at that database, run npm run db:deploy, and export TEST_DATABASE_URL for the same target before npm test. The native test writes synthetic append-only records and competes over the same review, revision and usage bucket. Discard the disposable database after the run. The suite skips this case when TEST_DATABASE_URL is absent. Never supply production credentials to tests.

Phase 2 verification in the sandbox covered Prisma schema validation and generation, embedded migrations, SQL constraints, readiness failure through the PostgreSQL adapter and shutdown through injection. Native initdb failed on shared memory permissions. Successful native client transactions, concurrent writers, seed execution and live Neon connectivity remain unverified.

### Integrity boundaries

Call approveFact only from a trusted review context. Supply the expected revision, a supporting evidence ID, a reason and all contradictory IDs. The transaction locks the claim. The database checks the final review and evidence at commit. Publish a ready revision through publishRevision with an explicit membership list. Snapshot facts and citations come from stored versions. Handle stale writes by re-reading the record before a fresh decision. Corrections use new revision numbers.

Validate normalized numeric strings with financialValue before writes because PostgreSQL can round decimal input. Use incrementUsage for atomic provider/model/day counts. The initial deterministic model identifier is rule-based-v1. Delivery settings use dailyDeliveryEnabled and weeklyDeliveryEnabled independently. No provider calls or scheduled work run in this phase.

## Backend Phase 3 · Repository and service boundaries

Use createServices(client) from src/services.js in a trusted process with an existing Prisma client. Fastify makes the same object available as app.services when a client is configured. Offline health-only instances expose null. The application owns the connection and shutdown. An independently started job closes its own database in finally. Service construction adds no routes.

| Service | Contract |
| --- | --- |
| articles.get(id) | Returns an article summary or MISSING_RESOURCE. |
| articles.list(filters) | Returns items and nextCursor. Default limit 25, maximum 100. |
| facts.approve(review) | Locks the fact and checks the revision, supporting evidence and full resolution set before recording a human decision. Trusted manual callers only. |
| reports.publish(revisionId, members) | Freezes cited membership and updates the ready revision in one serializable transaction. |
| usage.increment(input) | Atomically increments the UTC usage bucket. |

Article list filters accept q (literal title substring), sourceId, categoryId (any captured version), status, isRelevant, isDuplicate, from and to. Calendar boundaries use Asia/Kolkata publication dates. A range excludes unknown publication dates. Results sort by discoveredAt then ID, both descending. Use the returned cursor with the same filters. Page size may change. Cursors carry a position and filter digest. They confer no permissions and provide no snapshot isolation across requests. Decimal scores are strings, instants use UTC ISO strings. The summary projection excludes article bodies and descriptions.

Services validate inputs and make business decisions. Repositories own Prisma selections, filters, locks and writes. For a new transaction, supply a repository factory to src/database/transaction.js and use the transaction-scoped repository throughout the callback. A thrown error aborts the transaction. Re-read state and review the decision after a conflict before retrying. The Phase 2 integrity exports remain available for existing callers.

Domain errors contain fixed public messages. The HTTP handler translates them into the approved envelope. Unexpected failures follow the existing generic 500 path. Run npm test -- tests/unit for repository and service tests and npm test -- tests/integration/service-boundary.test.js for the HTTP error boundary. The test route exists only in its isolated Fastify instance.

## Backend Phase 4 · Source management

Trusted local callers use createServices(client, { adapters }).sources or inject adapters into buildApp. The default registry is empty and polling candidates are empty until an adapter is supplied. Source management has no public routes. The existing synthetic seed stays paused. This phase runs no scheduler or publisher requests.

An adapter definition supplies a unique key, source type, exact HTTPS baseUrls, a strict Zod config schema and a collect(context) function. Never put credentials in config or cursors. Persist non-secret options such as a feed category. Map any fixed option to reviewed endpoints inside trusted adapter code. Each future publisher adapter must enforce permissions, redirect destinations, request spacing, access restrictions and retention rules at the point of use. Registry checks apply to the configured starting URL.

### Operator sequence

1. register({ name, slug, type, adapterKey, baseUrl, config, priority, requestIntervalSec }) creates a paused record with polling off and UNKNOWN permission. The slug is unique. Priority and the interval default to 50 and 60 seconds.
2. Review the publisher's permission and use setPermission(id, value). UNKNOWN blocks collection. METADATA_ONLY, EXCERPTS_ONLY and FULL_CONTENT_ALLOWED yield progressively broader retention flags. Adapter registration and permission changes are trusted operations.
3. Call update(id, { status: 'ACTIVE', pollingEnabled: true }) after review. Only status, pollingEnabled, priority (0–100) and requestIntervalSec (positive integer) are accepted in a control patch. Use PAUSED for a temporary stop or DISABLED to retire a source while retaining history.
4. For changed options, pause first and use configure(id, config). This clears the old checkpoint, resets the success time, disables polling and requires another permission decision. Use a separate slug for a different publisher or feed identity.
5. Read get(id), list({ status, type, limit, cursor }), runs(id, { limit, cursor }) or health(id). Lists use the Phase 3 cursor conventions. Run history sorts by descending start time then ID, placing unstarted rows last. Health reports the latest run, safe failure code, adapter availability, last success, and earliest permitted next attempt. Eligibility describes configuration. It does not reserve a polling slot.

### Worker contract

due(limit) returns candidates by descending priority, oldest attempt first within a priority, then ID. Call start(id) to claim a slot. The transaction locks the source, rechecks eligibility, active runs, configuration and cooldown, then records a RUNNING attempt. Use this service for all claims. Direct insertion bypasses the application lock protocol.

The returned run, context and collect function are private worker data. The worker owns network calls outside the transaction. Apply requestIntervalSec between individual requests inside a multi-request adapter. The registry enforces the interval between run starts. Recheck policy before retaining material. Cancellation cannot recall an already-issued network request.

Call finish(sourceId, run.id, result) with status and nonnegative discovered, inserted, duplicates and failed counters. Optional failureCode values are TIMEOUT, ACCESS_DENIED, RATE_LIMITED, INVALID_RESPONSE and ADAPTER_FAILURE. Use COMPLETED with zero failures to commit checkpoint.cursor (opaque string or explicit null) and/or checkpoint.lastItemDate (Date). Omitted fields retain their prior values. Successful completion, cursor advancement and the source success timestamp commit together. PARTIAL, FAILED, CANCELLED and SKIPPED retain the previous checkpoint.

A pause, disabling polling or changing permission cancels outstanding work. Late completion fails with STALE_RUN. If a worker dies, inspect runs and explicitly cancel the abandoned run before resuming. Automatic recovery belongs to the scheduling phase.

### Tests

Run npm test -- tests/unit/sources.test.js tests/integration/database.test.js for fixture tests and embedded SQL selection checks. The optional tests/integration/postgres.test.js suite uses the disposable local _test setup above. It races two source claims, then races two finishes and checks the persisted checkpoint. Live publisher adapters belong to Phase 5.

## Backend Phase 5 · Feed collection and extraction

Run the collector from a trusted local worker. The API process neither polls nor exposes a trigger. The command processes one feed per invocation. No publisher is enabled by installation. The two parser dependencies are saxes for bounded XML parsing and parse5 for extracting plain text from feed markup. Both operate without executing page code.

### Configure and run

1. Obtain approval for the publisher, the polling interval, the exact feed and the amount of material you can retain. An RSS listing identifies a distribution method. Check publisher terms separately. Keep restricted publishers disabled. Use only public HTTPS URLs without credentials or tokens. Keep publisher secrets out of the JSON file and command line.
2. Set APPROVED_FEEDS in the private worker environment to a JSON object mapping publisher keys to reviewed URLs. For example, the following shows the shape with a synthetic path. Replace the path with an approved endpoint before registration.

       APPROVED_FEEDS='{"rbi":"https://rbi.org.in/synthetic-example.xml"}'

3. After installing and generating the client, run npm run collect -- register rbi from backend with the restricted DATABASE_URL. Registration returns a paused source ID. Save the ID for subsequent calls. Use the same exact URL configuration for runs. Changes to the path or query require reconfiguration while paused and a new permission review.
4. In trusted backend code, call sources.setPermission(id, 'METADATA_ONLY') only when retention of feed metadata is permitted. Then use sources.update(id, { status: 'ACTIVE', pollingEnabled: true, requestIntervalSec: 60 }) with the reviewed interval. Keep UNKNOWN and polling disabled when access is uncertain. A private operator can pause with sources.update(id, { status: 'PAUSED' }).
5. Run npm run collect -- run SOURCE_ID. The worker prints a sanitized run summary and closes its client. A partial or failed run exits nonzero. Check sources.health(id) and sources.runs(id) for the latest failure classification and counters. The programmatic entry point is createServices(client, { adapters }).collection.run(id). Obtain adapters and registrations from publisherAdapters(approvedFeeds) in src/modules/collection/publishers.js. Reuse the transport within a worker to share host throttling.

| Key | Publisher | Reviewed host family |
| --- | --- | --- |
| rbi | Reserve Bank of India | rbi.org.in |
| pib | Press Information Bureau | pib.gov.in |
| financial-express | Financial Express | financialexpress.com |
| business-standard | Business Standard | business-standard.com |
| businessline | The Hindu BusinessLine | thehindubusinessline.com |

Only the bare publisher host and its www form are supported. Feed links are citations. The collector never follows article links, downloads linked documents, renders scripts, or attempts to access subscriber-only articles. A publisher that requires redirects, authentication or a different distribution method needs a separately reviewed configuration.

### Network and retention behavior

The transport checks robots.txt before requesting the feed. A missing policy (404) is treated as empty. Applicable disallow prefixes take precedence, including a conservative prefix match for wildcards. Unreadable policy and access failures stop collection. Increase the configured interval if a publisher requires a longer crawl delay. Requests omit credentials, refuse redirects, use a 12-second timeout and enforce a decoded size limit of 512 KB for policy and 2 MB for feeds. One spaced retry is allowed on 502, 503 or 504 without Retry-After. A rate limit stops the run. Retry-After and host pacing are held in worker memory. Honor longer publisher cooldowns across worker restarts manually. Run one worker per origin.

RSS and Atom extraction retains the publisher, cited URL, title, available author, external ID and explicitly zoned publication time. Missing or ambiguous dates stay null. Feed HTML is converted to plain text. Always escape retained strings when rendering. Metadata-only omits summary and body. Excerpts are limited to 240 Unicode code points from the supplied summary. Full permission can retain a supplied feed body. Raw XML is discarded. Limits include 500 entries, XML complexity checks, no document types, and strict publisher host checks.

An active-run check precedes each request. A second check under the source lock protects persistence against cancellation or revoked permissions. Network work runs outside the transaction. The article, first immutable capture, run totals and successful checkpoint commit together. Repeated exact URLs within a source preserve existing evidence. Collection scans each available feed window and never filters solely by the last date. Partial runs keep valid entries and leave progress unchanged. The feed window can omit older material. This phase has no historical backfill, page crawling, semantic matching, correction detection, AI calls or scheduler.

### Validation

Run npm test -- tests/unit/collection.test.js tests/integration/collection.test.js for offline fixtures. They use synthetic XML, injected HTTP responses and a transaction fixture. tests/integration/postgres.test.js also includes a native replay and retention check for the disposable database described above. Live availability, permission and publisher-specific feed formatting require separate validation before activation.

## Backend Phase 6 · Normalization and deduplication

The Phase 5 collector now processes source identity, revisions and duplicate links before committing a run. No separate execution command, schema migration or external model is required. This supersedes the initial exact-URL replay behavior in Phase 5.

### Identity and evidence

- An article belongs to one source and canonical HTTPS URL. Remove known marketing parameters and ordinary fragments while retaining meaningful parameter order, repeated values, signed parameters and hash routes. Keep the original publisher link in capture metadata.
- Process the first occurrence of a canonical URL in each response. An unchanged replay leaves the article and capture untouched. A change to the retained title, publisher, author, timestamp, summary, authorized body fingerprint or external ID appends the next version. A later reversion also appends a version. Whitespace-only body changes share the same fingerprint.
- The current Article projection carries normalizedTitle and a nullable contentHash. Hashes use SHA-256 on permitted text after whitespace and Unicode normalization. Excerpts and metadata never supply a body hash. The per-version captureKey includes the permitted metadata needed to recognize replays.
- Collection still locks the source and validates its active run. A PostgreSQL transaction-scoped advisory lock serializes representative selection across publishers in this single-user worker. All article changes and snapshots commit with the source run. Fetching and initial normalization happen before this lock. Keep all writers on this path.
- Existing Phase 5 entries are reconciled on rediscovery. Old URLs containing tracking parameters are compared by canonical identity. When multiple historical records already share that identity, prefer a stored canonical record, otherwise the oldest discovered record. Prior captures retain their original values. There is no automatic destructive backfill.

### Matching policy

Within one source a repeat of the same canonical URL refers to the same article. Across distinct URLs, including other publishers, keep both records and point duplicateOfId directly to a primary. Each new snapshot records its run, normalization version, original URL and any initial match reason. A material correction can invalidate the current link and detach incoming links. Prior versions retain their historical match metadata. A duplicate link is a grouping aid. It grants no additional support or verification to a claim.

1. EXACT_CONTENT requires matching substantial permitted text, at least 240 characters and 25 distinct whitespace-separated tokens. Headline numeric and policy-direction signals must agree.
2. EXACT_HEADLINE requires a normalized core of at least 55 characters and nine distinct terms, both publication times known and at most 48 hours apart.
3. NEAR_HEADLINE uses the same checks and permits differences in a small set of editorial wrappers such as Breaking or Read more. When both bodies are available, different fingerprints veto either headline match. Identical generic headlines, conflicting figures and policy-direction changes should remain separate.

Exact candidates use existing database indexes. Near-headline lookup also examines up to 1,000 nearby primary rows across the batch date range. Wide ranges and paraphrases can miss matches. This deterministic policy favors separate records under uncertainty. Event clustering is deferred.

### Inspection and testing

Use services.articles.list({ isDuplicate: false }) for primary records or true for linked copies. Omit the flag to retain every citation. A run's inserted counter counts new URL records, including linked records. Its duplicates counter counts repeated feed entries and unchanged replays. SourceRun.metadata.normalization.revised counts extra captures of existing URLs and linked counts newly linked inserts. Revisions never overwrite previous captures, fact references or published snapshots.

Run npm test -- tests/unit/normalization.test.js tests/integration/collection.test.js tests/unit/articles.test.js to exercise normalization, corrections, publisher provenance and duplicate filtering. Run npm test for the full suite. The optional local PostgreSQL replay case also checks a correction after a replay.

## Phases 7–16 · Intelligence and delivery

The phase-by-phase implementation record and all open checks are maintained in [backend-phase-log.md](../docs/backend-phase-log.md). The roadmap supplied in the conversation omitted the titles and acceptance criteria for Phases 13–16; the implementation uses the product objectives for dashboard/report APIs, PDF, email, automation/recovery and private access, and records that assumption in the log.

### Private API routes

All non-health API routes require `Authorization: Bearer <PRIVATE_ACCESS_TOKEN>`. In production, startup fails unless the token is at least 32 characters. Generate one locally with `openssl rand -base64 48`; store it only in the private runtime environment. Do not put it in a URL, frontend bundle, GitHub Action log or source file. Health, readiness and liveness remain safe public probes.

The routes follow the standard `success/data/meta` or `success/error/meta` envelope:

- `GET /api/v1/articles` and `/api/v1/articles/:id`
- `GET/POST /api/v1/sources`, `GET/PATCH /api/v1/sources/:id`, and permission/config/run/health subroutes
- `GET /api/v1/developments`, `/api/v1/developments/:id`, `/api/v1/facts`, `/api/v1/regulations`, `/api/v1/jobs`
- `GET /api/v1/reports`, `GET /api/v1/reports/:revisionId`, `GET /api/v1/reports/:revisionId/pdf`
- `POST /api/v1/reports/prepare/:type` and `/api/v1/reports/publish/:revisionId`
- `GET/PUT /api/v1/settings/delivery` and `/api/v1/settings/ranking`

The PDF endpoint returns a base64 PDF inside the normal JSON envelope. Report preparation produces a READY revision. Publish only a completed snapshot; publication freezes revision content and article membership. A correction compiles the next revision.

### AI, evidence and scoring

Set `GEMINI_API_KEY` and/or `GROQ_API_KEY` only in the trusted worker/API environment. Gemini is tried first, then Groq, then deterministic rules. Calls have bounded timeouts/retries. No provider is required for startup. Models default to `gemini-3.5-flash-lite` and `llama-3.3-70b-versatile`, and can be set through `GEMINI_MODEL` and `GROQ_MODEL`.

Fact extraction creates `UNVERIFIED` claims. The private `POST /api/v1/facts/:id/evidence` route accepts an ArticleVersion ID and expected fact revision. Excerpts must exactly occur in that captured title/body. `supports: false` creates a conflict. `POST /api/v1/facts/:id/approve` must name a supporting evidence ID and all contradictory evidence IDs. Production access to both routes requires the private bearer token; database guards remain authoritative.

Scoring defaults to weights `30/25/20/15/10` and threshold `60`. Update both through the private ranking settings endpoint. Weights must sum to 100. The score is deterministic and explainable; it is not a fact-verification signal.

### Reports, PDF and email

`reportCompiler.prepare('DAILY'|'WEEKLY')` computes the prior IST day or prior Monday–Sunday interval. Report types have separate database identities. Every selected article membership stores a versioned snapshot with verified facts, support citations and regulatory status. PDFKit renders a READY or PUBLISHED revision to an in-memory Buffer.

Email delivery supports Gmail SMTP, Brevo API and Brevo SMTP. Set `EMAIL_PROVIDER=BREVO`, `EMAIL_API_KEY`, and a verified `EMAIL_FROM` to use Brevo's API; `EMAIL_FROM_NAME` is optional. Alternatively use `BREVO_SMTP_USER`, `BREVO_SMTP_KEY`, and `BREVO_SENDER_EMAIL`. Gmail remains available with `EMAIL_PROVIDER=GMAIL`, `GMAIL_USER`, and `GMAIL_APP_PASSWORD`. `REPORT_RECIPIENT` is required to queue report delivery. Daily and weekly switches are independent and default to false. A send outcome without a clear server response becomes `UNKNOWN`, is not retried, and needs operator reconciliation. No email connection occurs during startup. Live Brevo delivery has not yet been verified.

### Scheduled jobs

`npm run job -- JOB_TYPE IDEMPOTENCY_KEY [JSON_INPUT]` runs one recorded job. Supported types: `SOURCE_INGESTION`, `ARTICLE_PROCESSING`, `EVENT_CLUSTERING`, `FACT_EXTRACTION`, `FACT_VERIFICATION`, `REPORT_GENERATION`, `EMAIL_DELIVERY`, `RECOVERY` and `MAINTENANCE`. `FACT_VERIFICATION` uses the configured AI provider to assess captured evidence, BFSI/regulatory relevance, source authority, corroboration, and recency. Automated approval requires at least 90% confidence plus recent RBI/PIB evidence or two independent news publishers. Insufficient and conflicting evidence is not added to published reports. The Fact Desk also has a **Run AI verification** action.

GitHub workflows live in the repository root under `.github/workflows`. Required secrets include `DATABASE_URL`; add approved `APPROVED_FEEDS`, model keys, Gmail credentials and recipient only when their corresponding operations are authorized/configured. Source rows remain paused until explicitly configured. Schedules are best-effort and were not run in GitHub.

### Latest local verification

Run `npm test` from `backend/`. The native PostgreSQL suite is opt-in through a disposable `TEST_DATABASE_URL`; PGlite tests do not establish multi-connection or Neon behavior. `npm run db:validate` and `npm run db:generate` passed with the cached `PRISMA_SCHEMA_ENGINE_BINARY` override documented in the phase log. Live provider, SMTP, publisher, GitHub Actions and Vercel checks remain unverified. A local loopback bind was denied by the sandbox with `EPERM`; signal-driven shutdown remains unverified.
