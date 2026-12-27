# BFSI Intelligence System — v2.0 decision record

These decisions supersede conflicting provisions in Sections 7, 8, 10 and 15 of the v2.0 proposal. Phase 1 approved on 2026-12-27.

## Identity and delivery

Defer Phase 6 authentication and the Google OIDC integration. Omit Owner, Google sub and user tables for now. Revisit access control before exposing private endpoints.

Store daily and weekly delivery preferences independently in AppSetting. Changing one must preserve the other, including on Mondays when both reports are due.

## Fact verification

Require supporting FactEvidence linked to a captured ArticleVersion belonging to the cited Article before marking a Fact VERIFIED. Preserve the version reference when the article changes. Respect source retention permissions when capturing evidence.

Unresolved contradictions block verification. Record explicit conflict resolution in FactReview with the reviewer, reason and evidence considered. AI output alone cannot verify a claim.

## Publication

Freeze each published ReportRevision, its ReportArticle membership and snapshots, including citations. Prevent additions, edits and deletions after publication. Corrections create a new revision under the same Report. Historical rendering must use the published snapshot.

## AI usage

Require AIUsage.model for every provider, including rule-based processing. Retain uniqueness by provider, model and usage date. Use a stable ruleset identifier for rule-based usage.

## Pending policy decisions

- Which claims about the impact of automatically included official actions may appear in reports?
- What evidence permits retrying an email delivery with an UNKNOWN outcome?
