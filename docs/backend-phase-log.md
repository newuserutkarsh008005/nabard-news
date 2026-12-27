# BFSI Intelligence System — Backend Phase Log

**Implementation status:** all 16 phase deliverables are present in the local workspace. This records code completion, not production approval or live-service verification.

**Latest verification:** `cd backend && npm test` — 270 passed, 3 skipped, 0 failed. The skips require a disposable native PostgreSQL URL. JavaScript syntax checks and `npm ls --depth=0` passed. `npm ci --offline --no-audit --cache /private/tmp/bfsi-npm-cache` completed successfully. Prisma schema validation passed with `PRISMA_SCHEMA_ENGINE_BINARY` set to the cached schema engine.

## Roadmap status

| Phase | Deliverable | Status | Verification / limitation |
| --- | --- | --- | --- |
| 1 | Backend foundation | Implemented; previously approved | 30 tests at original handoff. Fastify, config, response envelopes, IDs, logging, health and errors. |
| 2 | Database and Prisma foundation | Implemented | Schema, two migrations, seed and SQL integrity guards. Embedded PostgreSQL tests pass; native PostgreSQL and Neon remain unverified. |
| 3 | Repository and service architecture | Implemented | Shared service factory, transaction boundaries, pagination and domain errors. |
| 4 | Source management | Implemented | Registry, permissions, cursors, run claims/history and private REST endpoints. |
| 5 | News collection and extraction | Implemented | RSS/Atom worker for the five configured publisher families. Sources remain paused until an operator reviews access and retention. |
| 6 | Normalization and deduplication | Implemented | Canonical URLs, capture versions, fingerprints and conservative duplicate links. |
| 7 | BFSI classification | Implemented | Versioned deterministic categories, exclusions, entities and RBI official-source override. |
| 8 | Event clustering and development detection | Implemented | Deterministic title/category/entity matching, primary/secondary memberships and development timelines. |
| 9 | AI provider integration | Implemented | Gemini → Groq → rules, bounded retries, structured validation, execution and usage records. No live provider call was made. |
| 10 | Fact extraction and verification | Implemented | Extracted claims remain unverified; evidence points to an immutable ArticleVersion; exact excerpt checks, conflict capture and human approval guards are wired. |
| 11 | Regulatory intelligence | Implemented | Official-source-only creation, guarded lifecycle transitions, status history and predecessor links. |
| 12 | Relevance scoring and ranking | Implemented | Explainable weighted score, configurable weights/threshold and official-action inclusion rule. |
| 13 | Dashboard and report APIs | Implemented | Private article, source, development, fact, regulatory, job and published-report reads; daily/weekly compiler and private settings APIs. |
| 14 | PDF generation | Implemented | PDFKit render to buffer, digest and private JSON/base64 API response. No object-storage service is configured. |
| 15 | Email delivery | Implemented | Gmail SMTP outbox, independent report toggles, bounded single attempts and UNKNOWN reconciliation. No live email was sent. |
| 16 | Automation, recovery and private deployment boundary | Implemented | GitHub Actions schedules, idempotent job records, stale-run recovery and production private bearer-token requirement. Workflows were not run in GitHub. |

Phases 13–16 were not described in the roadmap text received in this conversation. Their names and scope above are implementation assumptions derived from the stated dashboard, report, PDF, email, automation, recovery and private-access product objectives. The user authorized autonomous completion; the assumptions are recorded here rather than presented as supplied acceptance criteria.

## Implemented history

### Phases 1–6

These phases were already in the workspace before the latest continuation. Their files and earlier test snapshots are described in [the backend README](../backend/README.md) and remain in place. No Prisma schema or migration changes were required for the later service additions.

### Phase 7 — Classification

- Added deterministic rule-versioned classification for banking, financial services, monetary policy, regulation, insurance, financial markets, fintech, NBFC, economy and government schemes.
- Added phrase exclusions, entity aliases, financial-context rules and a verified RBI host/type/adapter override.
- Classification reads only content allowed by the source permission, stores rule/field explanations and does not assign relevance score or verified-fact status.
- Added classification worker command and history.

### Phase 8 — Developments

- Added bounded deterministic similarity using title overlap, category overlap, entity overlap and publication-time proximity.
- New developments get one primary report; later articles attach as related coverage. Matching writes occur inside a transaction and an article cannot be attached twice by the worker path.
- The method is intentionally conservative and does not use AI summaries or paraphrase matching.

### Phase 9 — AI

- Added Gemini and Groq HTTP adapters behind one service with Zod output checks, timeouts and one bounded retry for rate/temporary service failures. The configurable Gemini default is `gemini-3.5-flash-lite`; the Groq default is `llama-3.3-70b-versatile`.
- Rule fallback uses `rule-based-v1`; extraction returns no facts when deterministic processing cannot support one.
- AI execution records contain operation/provider/model/hash/latency/token counts and daily usage is atomically upserted. Provider response bodies and credentials are not logged.

### Phase 10 — Facts

- Added ArticleVersion-bound evidence creation with excerpt substring checks against the captured version.
- AI extraction creates unverified claims. Explicit supporting/contradicting evidence updates status through the database guard; human approval still requires a supporting evidence record and resolution of every contradiction.
- Verified report facts include supporting source citations only.

### Phase 11 — Regulatory intelligence

- Added official-source-gated regulatory record creation and explicit status transitions with captured-version history.
- Draft, notified, effective, implemented, withdrawn and superseded remain separate states. A superseding transition requires a predecessor.

### Phase 12 — Ranking

- Added `bfsi-score-v1`, weighted components (30/25/20/15/10), a configurable 60-point default threshold and a non-AI official regulatory-action inclusion rule.
- Private settings endpoints can update the full weight set and threshold. Score history keeps each explanation.

### Phases 13–16 — Product delivery and operation

- Added private REST endpoints for articles, sources, developments, facts, regulations, jobs, published report revisions and scoring/delivery settings.
- Report compilation uses previous IST calendar day or Monday–Sunday boundaries, creates separate daily/weekly identities and snapshots versioned articles, verified facts, evidence citations and regulatory state before publication.
- Published revisions cannot be recompiled in place. Corrections create the next revision. PDF responses are generated from the frozen revision.
- SMTP results with an ambiguous outcome are stored as `UNKNOWN`; they are not automatically resent. Delivery checks the relevant daily or weekly setting both at queue and claim time.
- Added daily ingestion/processing/publication, weekly publication and recovery workflows. Job identity and attempt records are persisted in PostgreSQL.
- Production startup requires a 32-character-or-longer private bearer token. It is not returned in configuration or health responses. This is a single shared private-access boundary, not user accounts or Google OAuth.

## Verification and operational limits

- `npm ci --offline --no-audit --cache /private/tmp/bfsi-npm-cache` — passed using the copied local npm cache.
- `npm test` — 270 passed, 3 skipped, 0 failed on the latest full run.
- `find src tests -name '*.js' -print0 | xargs -0 -n1 node --check` — passed.
- `npm ls --depth=0` — passed; installed top-level dependencies match the package manifest.
- Prisma schema validation and client generation — passed with `PRISMA_SCHEMA_ENGINE_BINARY=/Users/utkarshprakash/.cache/prisma/master/d1b3f377ca835d73fd50954a5e22128b9ebdd6b8/darwin-arm64/schema-engine` because the default cached engine path is not writable in this environment.
- Unit and in-process HTTP tests use fixtures; migration/integrity coverage uses embedded PGlite. Three tests in `tests/integration/postgres.test.js` remain skipped without `TEST_DATABASE_URL`.
- No live Neon migration, native PostgreSQL concurrency test, authorized publisher request, Gemini/Groq request, SMTP delivery, GitHub Actions run or Vercel deployment was performed. A direct loopback listener check was denied by the sandbox with `EPERM`; signal-driven shutdown was not verified.
- Source feeds start disabled and require reviewed `APPROVED_FEEDS`, permission and retention settings. No publisher content was fetched during this work.
- Email settings default false. SMTP credentials and recipient must be configured by the owner. An UNKNOWN delivery requires manual reconciliation.
- PDF output is held in memory; no object storage or archival file service is configured. Dashboard PDF API returns base64 inside the standard response envelope.
- A static private token is appropriate only for the current single-owner boundary. Google OIDC and account/session infrastructure remain deferred by the approved decision.
- GitHub schedule execution is best-effort. The workflows and timing have not been tested in GitHub; the runtime deployment target and Vercel compatibility remain unverified.

## How to maintain this log

Append implementation facts, test commands/results, review state, assumptions and unresolved operational checks when a phase changes. Keep prior test snapshots and never describe a skipped or unrun live check as passed. Record credential-free summaries only.
