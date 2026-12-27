BEGIN;
ALTER TABLE "AIUsage" ADD CHECK (btrim(model) <> '' AND "requestCount" >= 0 AND "successCount" >= 0 AND "failureCount" >= 0 AND "inputTokens" >= 0 AND "outputTokens" >= 0);
ALTER TABLE "AIExecution" ADD CHECK (btrim(model) <> '' AND "inputTokens" >= 0 AND "outputTokens" >= 0 AND "latencyMs" >= 0);
ALTER TABLE "Source" ADD CHECK ("requestIntervalSec" > 0 AND priority BETWEEN 0 AND 100);
ALTER TABLE "SourceRun" ADD CHECK (least(discovered,inserted,duplicates,failed) >= 0);
ALTER TABLE "Article" ADD CHECK ("relevanceScore" BETWEEN 0 AND 100 AND id IS DISTINCT FROM "duplicateOfId");
ALTER TABLE "Development" ADD CHECK ("relevanceScore" BETWEEN 0 AND 100);
ALTER TABLE "ScoreHistory" ADD CHECK (score BETWEEN 0 AND 100);
ALTER TABLE "ArticleCategory" ADD CHECK (confidence BETWEEN 0 AND 100);
ALTER TABLE "Fact" ADD CHECK (confidence BETWEEN 0 AND 100 AND revision >= 0 AND btrim(statement) <> '');
ALTER TABLE "ArticleVersion" ADD CHECK ("versionNumber" > 0 AND btrim(title) <> '' AND btrim(publisher) <> '' AND "canonicalUrl" ~ '^https?://[^[:space:]]+$');
CREATE UNIQUE INDEX one_primary ON "DevelopmentArticle" ("developmentId") WHERE "isPrimary";
ALTER TABLE "JobExecution" ADD CHECK ("maxAttempts" > 0 AND "attemptCount" BETWEEN 0 AND "maxAttempts");
ALTER TABLE "JobAttempt" ADD CHECK ("attemptNumber" > 0);
ALTER TABLE "EmailDelivery" ADD CHECK ("attemptNumber" > 0);
ALTER TABLE "AppSetting" ADD CHECK (key NOT IN ('dailyDeliveryEnabled','weeklyDeliveryEnabled') OR jsonb_typeof(value)='boolean');

CREATE FUNCTION immutable_record() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Immutable record' USING ERRCODE='23514';
END $$;
CREATE TRIGGER frozen_capture BEFORE UPDATE OR DELETE ON "ArticleVersion" FOR EACH ROW EXECUTE FUNCTION immutable_record();
CREATE TRIGGER frozen_evidence BEFORE UPDATE OR DELETE ON "FactEvidence" FOR EACH ROW EXECUTE FUNCTION immutable_record();
CREATE TRIGGER frozen_review BEFORE UPDATE OR DELETE ON "FactReview" FOR EACH ROW EXECUTE FUNCTION immutable_record();
CREATE TRIGGER frozen_resolution BEFORE UPDATE OR DELETE ON "FactResolution" FOR EACH ROW EXECUTE FUNCTION immutable_record();

ALTER TABLE "FactResolution" ADD FOREIGN KEY ("reviewId","factId") REFERENCES "FactReview"(id,"factId"),
  ADD FOREIGN KEY ("evidenceId","factId") REFERENCES "FactEvidence"(id,"factId");
ALTER TABLE "FactReview" ADD FOREIGN KEY ("supportId","factId") REFERENCES "FactEvidence"(id,"factId"),
  ADD CHECK (btrim(reason) <> '' AND btrim(reviewer) <> '' AND revision > 0);

-- A claim is append-only. Replace it with a new fact to avoid reusing prior approvals.
CREATE FUNCTION guard_claim() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP='INSERT' THEN
    IF NEW.revision <> 0 OR NEW.status <> 'UNVERIFIED' THEN RAISE EXCEPTION 'Invalid starting fact'; END IF;
  ELSE
    IF (to_jsonb(NEW) - ARRAY['revision','status','updatedAt']) IS DISTINCT FROM
       (to_jsonb(OLD) - ARRAY['revision','status','updatedAt']) OR NEW.revision <> OLD.revision + 1
    THEN RAISE EXCEPTION 'Invalid fact change'; END IF;
    NEW."updatedAt" := greatest(clock_timestamp(),OLD."updatedAt" + interval '1 millisecond');
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER claim_change BEFORE INSERT OR UPDATE ON "Fact" FOR EACH ROW EXECUTE FUNCTION guard_claim();

CREATE FUNCTION add_evidence() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE "Fact" SET revision=revision+1, status=CASE
    WHEN NEW.supports IS FALSE OR status='CONFLICTED' THEN 'CONFLICTED'::"FactStatus"
    WHEN NEW.supports IS TRUE OR status IN ('SUPPORTED','VERIFIED') THEN 'SUPPORTED'::"FactStatus"
    ELSE status END WHERE id=NEW."factId";
  RETURN NEW;
END $$;
CREATE TRIGGER register_evidence AFTER INSERT ON "FactEvidence" FOR EACH ROW EXECUTE FUNCTION add_evidence();

CREATE FUNCTION record_decision() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE "Fact" SET revision=NEW.revision, status=CASE NEW.decision
    WHEN 'APPROVE' THEN 'VERIFIED'::"FactStatus"
    WHEN 'REJECT' THEN 'REJECTED'::"FactStatus"
    WHEN 'MARK_CONFLICTING' THEN 'CONFLICTED'::"FactStatus"
    ELSE CASE WHEN status='CONFLICTED' THEN status ELSE 'UNVERIFIED'::"FactStatus" END END
  WHERE id=NEW."factId" AND revision=NEW.revision-1;
  IF NOT FOUND THEN RAISE EXCEPTION 'Stale decision'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER review_fact AFTER INSERT ON "FactReview" FOR EACH ROW EXECUTE FUNCTION record_decision();

CREATE FUNCTION resolve_conflict() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM 1 FROM "Fact" f JOIN "FactReview" r ON r."factId"=f.id AND r.revision=f.revision
    JOIN "FactEvidence" e ON e."factId"=f.id
    WHERE f.id=NEW."factId" AND r.id=NEW."reviewId" AND r.decision='APPROVE'
    AND e.id=NEW."evidenceId" AND e.supports IS FALSE FOR UPDATE OF f;
  IF NOT FOUND THEN RAISE EXCEPTION 'Invalid resolution'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER resolution_check BEFORE INSERT ON "FactResolution" FOR EACH ROW EXECUTE FUNCTION resolve_conflict();

CREATE FUNCTION enforce_verified() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.status='VERIFIED' AND NOT EXISTS (
    SELECT 1 FROM "FactReview" r JOIN "FactEvidence" s ON s.id=r."supportId" AND s."factId"=r."factId"
    WHERE r."factId"=NEW.id AND r.revision=NEW.revision AND r.decision='APPROVE'
      AND r.reviewer='HUMAN' AND s.supports IS TRUE
      AND NOT EXISTS (SELECT 1 FROM "FactEvidence" e WHERE e."factId"=NEW.id AND e.supports IS FALSE
        AND NOT EXISTS (SELECT 1 FROM "FactResolution" x WHERE x."reviewId"=r.id AND x."evidenceId"=e.id))
  ) THEN RAISE EXCEPTION 'Verification requires reviewed support and resolved conflicts'; END IF;
  RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER verify_at_commit AFTER INSERT OR UPDATE ON "Fact"
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION enforce_verified();

ALTER TABLE "Report" ADD CHECK (
  (type='DAILY' AND "periodStart"="periodEnd") OR
  (type='WEEKLY' AND extract(isodow FROM "periodStart")=1 AND "periodEnd"="periodStart"+6));
ALTER TABLE "ReportRevision" ADD CHECK ("revisionNumber">0 AND (status='PUBLISHED')=("publishedAt" IS NOT NULL));
ALTER TABLE "ReportArticle" ADD FOREIGN KEY ("articleVersionId","articleId") REFERENCES "ArticleVersion"(id,"articleId"),
  ADD CHECK ("relevanceScore" BETWEEN 0 AND 100);
CREATE TRIGGER stable_identity BEFORE UPDATE ON "Report" FOR EACH ROW EXECUTE FUNCTION immutable_record();

-- Touching the draft creates a write conflict even under snapshot isolation.
CREATE FUNCTION guard_membership() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP='UPDATE' AND OLD."reportRevisionId"<>NEW."reportRevisionId" THEN
    RAISE EXCEPTION 'Revision reassignment forbidden';
  END IF;
  UPDATE "ReportRevision" SET title=title WHERE id=CASE WHEN TG_OP='DELETE' THEN OLD."reportRevisionId" ELSE NEW."reportRevisionId" END
    AND status <> 'PUBLISHED';
  IF NOT FOUND THEN RAISE EXCEPTION 'Membership frozen'; END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER membership_guard BEFORE INSERT OR UPDATE OR DELETE ON "ReportArticle" FOR EACH ROW EXECUTE FUNCTION guard_membership();

CREATE FUNCTION guard_publication() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  member record;
  claim jsonb;
  frozen jsonb := '[]';
BEGIN
  IF TG_OP <> 'INSERT' AND OLD.status='PUBLISHED' THEN RAISE EXCEPTION 'Published revision frozen'; END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  IF TG_OP='UPDATE' AND (NEW."reportId",NEW."revisionNumber",NEW.id) IS DISTINCT FROM (OLD."reportId",OLD."revisionNumber",OLD.id)
    THEN RAISE EXCEPTION 'Revision identity frozen'; END IF;
  IF NEW.status <> 'PUBLISHED' THEN RETURN NEW; END IF;
  IF TG_OP='INSERT' OR jsonb_typeof(NEW.content)<>'object' OR btrim(NEW.title)='' THEN RAISE EXCEPTION 'Invalid publication'; END IF;
  FOR member IN SELECT a.*,v.title,v.publisher,v."canonicalUrl" FROM "ReportArticle" a
    JOIN "ArticleVersion" v ON v.id=a."articleVersionId" WHERE a."reportRevisionId"=NEW.id ORDER BY a.id LOOP
    IF (jsonb_typeof(member.snapshot)='object' AND member.snapshot->>'title'=member.title
      AND member.snapshot->>'publisher'=member.publisher AND member.snapshot->>'url'=member."canonicalUrl"
      AND member.snapshot->>'articleVersionId'=member."articleVersionId"
      AND jsonb_typeof(member.snapshot->'score')='number' AND (member.snapshot->>'score')::numeric=member."relevanceScore"
      AND jsonb_typeof(member.snapshot->'facts')='array') IS NOT TRUE THEN RAISE EXCEPTION 'Incomplete snapshot'; END IF;
    FOR claim IN SELECT value FROM jsonb_array_elements(member.snapshot->'facts') LOOP
      IF (jsonb_typeof(claim->'evidence')='array' AND jsonb_array_length(claim->'evidence')>0
        AND jsonb_typeof(claim->'citations')='array' AND jsonb_array_length(claim->'citations')>0
        AND EXISTS (SELECT FROM "Fact" f WHERE f.id=claim->>'id' AND f.statement=claim->>'statement'
          AND f.status::text=claim->>'status'
          AND EXISTS (SELECT 1 FROM "FactEvidence" e WHERE e."factId"=f.id AND e."articleVersionId"=member."articleVersionId")
          AND (claim->'evidence',claim->'citations') = (SELECT
            jsonb_agg(jsonb_build_object('id',e.id,'articleVersionId',e."articleVersionId",'supports',e.supports,'location',e.location) ORDER BY e.id COLLATE "C"),
            jsonb_agg(v."canonicalUrl" ORDER BY e.id COLLATE "C")
            FROM "FactEvidence" e JOIN "ArticleVersion" v ON v.id=e."articleVersionId" WHERE e."factId"=f.id))) IS NOT TRUE THEN RAISE EXCEPTION 'Incomplete fact'; END IF;
    END LOOP;
    frozen := frozen || to_jsonb(member);
  END LOOP;
  IF frozen='[]' THEN RAISE EXCEPTION 'Empty publication'; END IF;
  NEW."contentHash" := encode(sha256(convert_to(((to_jsonb(NEW)-'contentHash') || jsonb_build_object('members',frozen))::text,'UTF8')),'hex');
  RETURN NEW;
END $$;
CREATE TRIGGER freeze_revision BEFORE INSERT OR UPDATE OR DELETE ON "ReportRevision" FOR EACH ROW EXECUTE FUNCTION guard_publication();
COMMIT;
