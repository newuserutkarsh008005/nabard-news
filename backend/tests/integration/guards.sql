-- Run only in a new disposable database. All fixtures roll back.
BEGIN;
CREATE FUNCTION pg_temp.must_fail(command text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  BEGIN
    EXECUTE command;
    SET CONSTRAINTS ALL IMMEDIATE;
  EXCEPTION WHEN integrity_constraint_violation OR numeric_value_out_of_range OR raise_exception THEN
    RETURN;
  END;
  RAISE EXCEPTION 'Expected rejection for %',command;
END $$;

INSERT INTO "Source"(id,name,slug,"baseUrl",type,"adapterKey") VALUES ('s','Fixture','fixture','https://example.invalid','NEWS','test');
INSERT INTO "Article"(id,"sourceId","canonicalUrl","originalUrl",title,"normalizedTitle") VALUES ('a','s','https://example.invalid/a','https://example.invalid/a','Title','title');
INSERT INTO "ArticleVersion"(id,"articleId","versionNumber",title,publisher,"canonicalUrl") VALUES ('v','a',1,'Title','Fixture','https://example.invalid/a');
INSERT INTO "Fact"(id,statement) VALUES ('f','Claim'), ('g','Another');
SELECT pg_temp.must_fail($q$UPDATE "Fact" SET status='VERIFIED',revision=1 WHERE id='f'$q$);
SELECT pg_temp.must_fail($q$INSERT INTO "FactEvidence"(id,"factId","articleVersionId","evidenceType") VALUES ('bad','f','missing','link')$q$);
INSERT INTO "FactEvidence"(id,"factId","articleVersionId","evidenceType",supports) VALUES ('e','f','v','link',true),('x','f','v','link',false);
SELECT pg_temp.must_fail($q$INSERT INTO "FactReview"(id,"factId","supportId",reason,revision,decision,reviewer) VALUES ('r','f','e','review',3,'APPROVE','HUMAN')$q$);
SELECT pg_temp.must_fail($q$INSERT INTO "FactReview"(id,"factId","supportId",reason,revision,decision,reviewer) VALUES ('auto','g','e','AI only',1,'APPROVE','AI')$q$);
INSERT INTO "FactReview"(id,"factId","supportId",reason,revision,decision,reviewer) VALUES ('r','f','e','review',3,'APPROVE','HUMAN');
INSERT INTO "FactResolution"(id,"factId","reviewId","evidenceId") VALUES ('res','f','r','x');
SET CONSTRAINTS ALL IMMEDIATE;
DO $$ BEGIN IF (SELECT status FROM "Fact" WHERE id='f') <> 'VERIFIED' THEN RAISE EXCEPTION 'Missing approval'; END IF; END $$;
SELECT pg_temp.must_fail($q$DELETE FROM "FactEvidence" WHERE id='e'$q$);
SELECT pg_temp.must_fail($q$UPDATE "ArticleVersion" SET title='altered'$q$);
INSERT INTO "Report"(id,type,"periodStart","periodEnd") VALUES ('d','DAILY','2026-12-27','2026-12-27'),('w','WEEKLY','2026-12-21','2026-12-27');
SELECT pg_temp.must_fail($q$INSERT INTO "Report"(id,type,"periodStart","periodEnd") VALUES ('d2','DAILY','2026-12-27','2026-12-27')$q$);
INSERT INTO "ReportRevision"(id,"reportId","revisionNumber",title,content) VALUES ('rev','d',1,'Test','{}');
INSERT INTO "ReportArticle"(id,"reportRevisionId","articleId","articleVersionId","relevanceScore") VALUES ('m','rev','a','v',80);
SELECT pg_temp.must_fail($q$UPDATE "ReportRevision" SET status='PUBLISHED',"publishedAt"=now()$q$);
UPDATE "ReportArticle" SET snapshot='{"articleVersionId":"v","title":"Title","url":"https://example.invalid/a","publisher":"Fixture","score":80,"facts":[{"id":"f","statement":"Claim","status":"VERIFIED","evidence":[{"id":"e","supports":true,"articleVersionId":"v","location":null},{"id":"x","supports":false,"articleVersionId":"v","location":null}],"citations":["https://example.invalid/a","https://example.invalid/a"]}]}';
UPDATE "ReportRevision" SET status='PUBLISHED',"publishedAt"=now();
SELECT pg_temp.must_fail($q$DELETE FROM "ReportRevision"$q$);
SELECT pg_temp.must_fail($q$UPDATE "ReportRevision" SET title='rewrite'$q$);
SELECT pg_temp.must_fail($q$DELETE FROM "ReportArticle"$q$);
SELECT pg_temp.must_fail($q$UPDATE "ReportArticle" SET snapshot=NULL$q$);
INSERT INTO "ReportRevision"(id,"reportId","revisionNumber",title,content) VALUES ('rev2','d',2,'Correction','{}');
INSERT INTO "FactEvidence"(id,"factId","articleVersionId","evidenceType",supports) VALUES ('y','f','v','link',false);
DO $$ BEGIN
  IF (SELECT status FROM "Fact" WHERE id='f') <> 'CONFLICTED' OR
    (SELECT snapshot #>> '{facts,0,status}' FROM "ReportArticle" WHERE id='m') <> 'VERIFIED'
  THEN RAISE EXCEPTION 'Snapshot integrity failure'; END IF;
END $$;
INSERT INTO "AIUsage"(id,provider,model,"usageDate") VALUES ('u','RULE_BASED','rule-based-v1',current_date);
SELECT pg_temp.must_fail($q$INSERT INTO "AIUsage"(id,provider,model,"usageDate") VALUES ('z','RULE_BASED','rule-based-v1',current_date)$q$);
SELECT pg_temp.must_fail($q$INSERT INTO "AIUsage"(id,provider,model,"usageDate") VALUES ('z','RULE_BASED',' ',current_date)$q$);
INSERT INTO "JobExecution"(id,"jobType","idempotencyKey") VALUES ('j','RECOVERY','unique-job');
INSERT INTO "JobAttempt"(id,"jobExecutionId","attemptNumber",status) VALUES ('ja','j',1,'RUNNING');
SELECT pg_temp.must_fail($q$INSERT INTO "JobAttempt"(id,"jobExecutionId","attemptNumber",status) VALUES ('ja2','j',1,'RUNNING')$q$);
SELECT pg_temp.must_fail($q$INSERT INTO "Fact"(id,statement,"numericValue") VALUES ('overflow','Invalid',10000000000000000)$q$);
SELECT pg_temp.must_fail($q$UPDATE "Report" SET "periodStart"='2026-12-26' WHERE id='d'$q$);
SELECT pg_temp.must_fail($q$INSERT INTO "ReportArticle"(id,"reportRevisionId","articleId","articleVersionId") VALUES ('extra','rev','a','v')$q$);
ROLLBACK;
