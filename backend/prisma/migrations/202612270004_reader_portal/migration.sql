BEGIN;

CREATE TABLE "ReaderFeedback" (
  "id" text PRIMARY KEY,
  "readerKeyHash" varchar(64) NOT NULL,
  "type" varchar(24) NOT NULL,
  "developmentId" text,
  "rating" integer,
  "title" varchar(240),
  "url" varchar(2000),
  "content" varchar(8000),
  "whyItMatters" varchar(2000),
  "createdAt" timestamptz(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ReaderFeedback_type_check" CHECK ("type" IN ('UTILITY_RATING', 'NEWS_SUGGESTION')),
  CONSTRAINT "ReaderFeedback_rating_check" CHECK (
    ("type" = 'UTILITY_RATING' AND "developmentId" IS NOT NULL AND "rating" BETWEEN 1 AND 5 AND "content" IS NULL)
    OR ("type" = 'NEWS_SUGGESTION' AND "developmentId" IS NULL AND "rating" IS NULL AND length(trim(coalesce("content", ''))) >= 20)
  ),
  CONSTRAINT "ReaderFeedback_developmentId_fkey" FOREIGN KEY ("developmentId") REFERENCES "Development"("id") ON DELETE SET NULL ON UPDATE RESTRICT
);

CREATE UNIQUE INDEX "ReaderFeedback_readerKeyHash_developmentId_type_key" ON "ReaderFeedback"("readerKeyHash", "developmentId", "type");
CREATE INDEX "ReaderFeedback_readerKeyHash_type_createdAt_idx" ON "ReaderFeedback"("readerKeyHash", "type", "createdAt");
CREATE INDEX "ReaderFeedback_developmentId_type_idx" ON "ReaderFeedback"("developmentId", "type");

COMMIT;
