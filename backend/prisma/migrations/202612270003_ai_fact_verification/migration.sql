BEGIN;

ALTER TABLE "FactReview" ADD COLUMN confidence numeric(5,2) CHECK (confidence BETWEEN 0 AND 100);
ALTER TABLE "FactEvidence" ADD COLUMN "assessedBy" text;

CREATE OR REPLACE FUNCTION record_decision() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE "Fact" SET revision=NEW.revision, confidence=coalesce(NEW.confidence, confidence), status=CASE NEW.decision
    WHEN 'APPROVE' THEN 'VERIFIED'::"FactStatus"
    WHEN 'REJECT' THEN 'REJECTED'::"FactStatus"
    WHEN 'MARK_CONFLICTING' THEN 'CONFLICTED'::"FactStatus"
    ELSE CASE WHEN status='CONFLICTED' THEN status ELSE 'UNVERIFIED'::"FactStatus" END END
  WHERE id=NEW."factId" AND revision=NEW.revision-1;
  IF NOT FOUND THEN RAISE EXCEPTION 'Stale decision'; END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION enforce_verified() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.status='VERIFIED' AND NOT EXISTS (
    SELECT 1 FROM "FactReview" r
    JOIN "FactEvidence" s ON s.id=r."supportId" AND s."factId"=r."factId"
    WHERE r."factId"=NEW.id AND r.revision=NEW.revision AND r.decision='APPROVE'
      AND s.supports IS TRUE
      AND NOT EXISTS (SELECT 1 FROM "FactEvidence" e WHERE e."factId"=NEW.id AND e.supports IS FALSE
        AND NOT EXISTS (SELECT 1 FROM "FactResolution" x WHERE x."reviewId"=r.id AND x."evidenceId"=e.id))
      AND (r.reviewer <> 'AI' OR (
        r.confidence >= 90
        AND (
          EXISTS (SELECT 1 FROM "FactEvidence" ai_support
            JOIN "ArticleVersion" av ON av.id=ai_support."articleVersionId"
            JOIN "Article" a ON a.id=av."articleId"
            JOIN "Source" src ON src.id=a."sourceId"
            WHERE ai_support."factId"=NEW.id AND ai_support."assessedBy"='AI' AND ai_support.supports IS TRUE AND src.type='OFFICIAL'
              AND coalesce(av."publishedAt", av."capturedAt") >= now() - interval '90 days'
              AND coalesce(av."publishedAt", av."capturedAt") <= now())
          OR (SELECT count(DISTINCT src.slug) FROM "FactEvidence" ai_support
            JOIN "ArticleVersion" av ON av.id=ai_support."articleVersionId"
            JOIN "Article" a ON a.id=av."articleId"
            JOIN "Source" src ON src.id=a."sourceId"
            WHERE ai_support."factId"=NEW.id AND ai_support."assessedBy"='AI' AND ai_support.supports IS TRUE AND src.type='NEWS'
              AND coalesce(av."publishedAt", av."capturedAt") >= now() - interval '90 days'
              AND coalesce(av."publishedAt", av."capturedAt") <= now()) >= 2
        )
      ))
  ) THEN RAISE EXCEPTION 'Verification requires reviewed support, resolved conflicts, and qualifying source evidence'; END IF;
  RETURN NULL;
END $$;

COMMIT;
