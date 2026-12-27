# Backend Phase 2 — database reconciliation

**Design approved before implementation.** Inputs are the supplied Prisma design, the [approved decisions](../architecture.md), the [API proposal](../api/contracts.md), and the master backend roadmap through the supplied portion of Phase 12. At review time the repository contained no prior schema or migration history. This review does not establish the state of any remote database.

## Decision hierarchy

Use the backend roadmap for phase numbering and stack. The roadmap replaces the original API framework, database host, fallback AI, PDF library and mail transport choices where they differ. Retain the approved JSON envelope and the evidence, publication and settings decisions. The API proposal remains a draft outside that envelope.

## Mapping from supplied Prisma design

The table uses target names. Preserve existing IDs and map legacy records by their actual keys.

| Target group | Proposed change |
| --- | --- |
| Source, SourceRun, IngestionCursor | Preserve source identity, permissions, run counts and one cursor per source. Distinguish official origin from regulatory classification. |
| Article, ArticleVersion, ArticleProcessingRun | Keep source and canonical URL uniqueness. Freeze version number, captured title, publisher, URL, publication time, permitted content and fingerprint. Preserve metadata-only captures. |
| Category, ArticleCategory, Entity, ArticleEntity | Retain hierarchy and joins. Keep classification history per version with rule identifier and explanation. |
| Development, DevelopmentArticle, DevelopmentEntity | Retain event membership and attribution. Allow at most one primary membership per development. Store score components and scoring version separately from current score. |
| Fact, FactEvidence, FactReview | Require version-specific evidence and append-only reviews. Add a review-to-evidence resolution relation. |
| RegulatoryUpdate, RegulatoryStatusHistory | Retain authority, reference, dates and history. Add predecessor links and version-linked evidence. Adopt roadmap lifecycle states. Preserve historical status dates. |
| AIExecution, AIUsage | Use GROQ for the fallback provider. Require a nonblank model on usage. Use rule-based-v1 for the initial deterministic model. |
| JobExecution, JobAttempt, SystemEvent | Preserve idempotency, unique attempt numbers, bounded attempts and sanitized audit metadata. |
| Report, ReportRevision, ReportArticle | Retain logical identity, unique revision numbers and revision-scoped membership. Freeze publication as described below. |
| EmailOutbox, EmailDelivery | Keep delivery linked to the exact revision. Retain unique outbox key and attempt sequence. UNKNOWN stays on hold pending reconciliation policy. |
| AppSetting | Keep independent boolean dailyDeliveryEnabled and weeklyDeliveryEnabled keys. Update only supplied keys in a transaction. No identity or session tables. |

Use Prisma field and table mappings where existing physical names differ. Inspect the actual target catalog before proposing any rename or baseline. Never infer an empty production database from the local tree.

## Integrity and transaction boundaries

### Facts

Use UNVERIFIED, SUPPORTED, CONFLICTED, VERIFIED and REJECTED. Map the supplied UNVERIFIED equivalent, supported and conflicting states by meaning. Reassess legacy VERIFIED against the new criteria. Preserve the original decision in history. The draft API uses CONFLICTING and nullable supports. Map the wire value explicitly if retained. True means support, false contradiction and null undecided.

Require a foreign key from FactEvidence to ArticleVersion. Derive the article through that version or enforce the pair with a composite foreign key. Never infer a historical version from the latest article. Flag ambiguous legacy links for review. Preserve captured references even when excerpt retention is prohibited.

Serialize writes on the parent Fact, compare the expected revision, and re-read evidence before approval. Use a monotonic revision for concurrency and a UTC updatedAt for display. Record a trusted non-AI review with a nonblank rationale and the evidence considered. Link each resolution to a specific contradiction and review of the same fact using composite keys. A newly introduced contradiction reopens the conflict. Replacing a claim requires a new review.

Use database guards on fact, evidence, review and resolution writes to serialize concurrent changes and check final state at commit. VERIFIED requires supporting evidence, an applicable approval and zero unresolved contradictions. Reject direct bypasses, removal of the last support, cross-fact resolutions and destructive changes to evidence history. Restrict the runtime role from schema changes and trigger bypass. AI confidence is never a verification predicate.

### Reports

Make (type, periodStart, periodEnd) unique. Use inclusive Asia/Kolkata calendar dates. DAILY requires equal endpoints and WEEKLY requires Monday through Sunday. Monday publication for the prior day and prior week can share an end date. Reject duplicate periods of the same type. Keep revision numbers unique per report.

Publish in one transaction. Lock Report then ReportRevision, validate draft membership, capture the report content and snapshots, compute the content hash and mark published last. Require each membership snapshot to be a non-null JSON object with validated title, publisher, source URL, version identifier, score, facts, statuses, evidence and citations. Allow empty fact arrays when no facts are asserted. Reject JSON null as well as SQL NULL. Historical rendering reads frozen values exclusively.

Guard revision update and deletion, parent identity changes and membership insert, update, reassignment and deletion. Serialize membership mutations against publication using the same revision lock. Check both old and new parents on reassignment. Prevent cascades from erasing history. Corrections append a new revision under the locked report. Preserve the prior published revision while the correction is a draft.

### Storage

Use timestamptz(3) for instants, UTC for application timestamps and AI usage dates, and date for calendar-only values. Preserve date-only regulatory deadlines without inventing times. Retain decimal(24,8) for normalized financial quantities with explicit unit and currency. Reject excess precision before insertion. Store exact source text where permitted. Use decimal(5,2) for 0–100 scores with range checks. Apply nonnegative checks to usage and run counters and enforce valid attempt and period bounds.

Enforce uniqueness on (provider, model, usageDate) and increment counters atomically. Reject blank model identifiers. Preserve unknown historical model identities for investigation. Index evidence by fact and version, reports by type and period, articles by source and publication time, jobs by status and creation time and deliveries by status and schedule.

## Verification plan after approval

1. Inspect existing objects and migration history using a restricted connection. Resolve unmappable records before applying changes. Review generated SQL including custom constraints and triggers. Separate runtime and migration credentials.
2. Exercise a disposable PostgreSQL database with isolated fixtures. Check direct SQL bypasses, concurrent verification versus evidence changes, publication versus membership edits, historical snapshot stability, revision corrections and Monday identities.
3. Test concurrent usage increments, independent setting updates, precision boundaries, foreign keys and duplicate attempts. Seed development data idempotently with synthetic fixtures and delivery disabled.
4. Verify safe connection failure, readiness, liveness independence and close behavior. Preserve offline Phase 1 tests. Keep migrations out of API startup.

## Approved decisions

- Approved explicit non-AI approval for VERIFIED and the proposed mapping between CONFLICTED and the draft API terminology.
- Approved the storage precision and UTC usage-day boundary. Report periods continue to use Asia/Kolkata.
- Approved the review before migration work. Automatic impact claims and ambiguous SMTP retries remain open publication policies.
