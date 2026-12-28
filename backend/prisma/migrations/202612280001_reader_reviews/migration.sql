CREATE TABLE "ReaderReview" (
  "id" text PRIMARY KEY,
  "content" jsonb NOT NULL,
  "provider" varchar(32) NOT NULL,
  "model" varchar(128),
  "createdAt" timestamptz(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" timestamptz(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "developmentId" text NOT NULL,
  "articleVersionId" text NOT NULL,
  CONSTRAINT "ReaderReview_developmentId_fkey" FOREIGN KEY ("developmentId") REFERENCES "Development"("id") ON DELETE CASCADE ON UPDATE RESTRICT,
  CONSTRAINT "ReaderReview_articleVersionId_fkey" FOREIGN KEY ("articleVersionId") REFERENCES "ArticleVersion"("id") ON DELETE CASCADE ON UPDATE RESTRICT
);
CREATE UNIQUE INDEX "ReaderReview_developmentId_articleVersionId_key" ON "ReaderReview"("developmentId", "articleVersionId");
CREATE INDEX "ReaderReview_updatedAt_idx" ON "ReaderReview"("updatedAt");
