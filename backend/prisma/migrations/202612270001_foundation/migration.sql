-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "SourceType" AS ENUM ('OFFICIAL', 'NEWS');

-- CreateEnum
CREATE TYPE "SourceStatus" AS ENUM ('ACTIVE', 'PAUSED', 'DISABLED');

-- CreateEnum
CREATE TYPE "Permission" AS ENUM ('UNKNOWN', 'METADATA_ONLY', 'EXCERPTS_ONLY', 'FULL_CONTENT_ALLOWED');

-- CreateEnum
CREATE TYPE "RunStatus" AS ENUM ('QUEUED', 'RUNNING', 'COMPLETED', 'PARTIAL', 'FAILED', 'CANCELLED', 'SKIPPED');

-- CreateEnum
CREATE TYPE "ArticleStatus" AS ENUM ('DISCOVERED', 'EXTRACTED', 'NORMALIZED', 'PROCESSING', 'PROCESSED', 'REJECTED', 'FAILED');

-- CreateEnum
CREATE TYPE "FactStatus" AS ENUM ('UNVERIFIED', 'SUPPORTED', 'CONFLICTED', 'VERIFIED', 'REJECTED');

-- CreateEnum
CREATE TYPE "ReviewDecision" AS ENUM ('APPROVE', 'REJECT', 'MARK_CONFLICTING', 'NEEDS_MORE_EVIDENCE');

-- CreateEnum
CREATE TYPE "RegulatoryStatus" AS ENUM ('PROPOSED', 'DRAFT', 'APPROVED', 'NOTIFIED', 'EFFECTIVE', 'IMPLEMENTED', 'WITHDRAWN', 'SUPERSEDED');

-- CreateEnum
CREATE TYPE "AIProvider" AS ENUM ('GEMINI', 'GROQ', 'RULE_BASED');

-- CreateEnum
CREATE TYPE "AIStatus" AS ENUM ('SUCCESS', 'FAILED', 'FALLBACK_USED', 'TIMEOUT');

-- CreateEnum
CREATE TYPE "JobType" AS ENUM ('SOURCE_INGESTION', 'ARTICLE_PROCESSING', 'EVENT_CLUSTERING', 'FACT_EXTRACTION', 'FACT_VERIFICATION', 'REPORT_GENERATION', 'EMAIL_DELIVERY', 'RECOVERY', 'MAINTENANCE');

-- CreateEnum
CREATE TYPE "JobTrigger" AS ENUM ('SCHEDULED', 'MANUAL', 'RECOVERY');

-- CreateEnum
CREATE TYPE "ReportType" AS ENUM ('DAILY', 'WEEKLY');

-- CreateEnum
CREATE TYPE "ReportStatus" AS ENUM ('DRAFT', 'PROCESSING', 'READY', 'PUBLISHED', 'FAILED');

-- CreateEnum
CREATE TYPE "EmailStatus" AS ENUM ('PENDING', 'SENDING', 'SENT', 'FAILED', 'UNKNOWN');

-- CreateTable
CREATE TABLE "Source" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "baseUrl" TEXT NOT NULL,
    "type" "SourceType" NOT NULL,
    "status" "SourceStatus" NOT NULL DEFAULT 'PAUSED',
    "contentPermission" "Permission" NOT NULL DEFAULT 'UNKNOWN',
    "adapterKey" TEXT NOT NULL,
    "config" JSONB,
    "priority" INTEGER NOT NULL DEFAULT 50,
    "pollingEnabled" BOOLEAN NOT NULL DEFAULT false,
    "requestIntervalSec" INTEGER NOT NULL DEFAULT 60,
    "lastAttemptAt" TIMESTAMPTZ(3),
    "lastSuccessfulAt" TIMESTAMPTZ(3),
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Source_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SourceRun" (
    "id" TEXT NOT NULL,
    "status" "RunStatus" NOT NULL DEFAULT 'RUNNING',
    "startedAt" TIMESTAMPTZ(3),
    "completedAt" TIMESTAMPTZ(3),
    "errorMessage" TEXT,
    "discovered" INTEGER NOT NULL DEFAULT 0,
    "inserted" INTEGER NOT NULL DEFAULT 0,
    "duplicates" INTEGER NOT NULL DEFAULT 0,
    "failed" INTEGER NOT NULL DEFAULT 0,
    "metadata" JSONB,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sourceId" TEXT NOT NULL,

    CONSTRAINT "SourceRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "IngestionCursor" (
    "id" TEXT NOT NULL,
    "cursor" TEXT,
    "lastItemDate" TIMESTAMPTZ(3),
    "lastRunAt" TIMESTAMPTZ(3),
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sourceId" TEXT NOT NULL,

    CONSTRAINT "IngestionCursor_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Article" (
    "id" TEXT NOT NULL,
    "canonicalUrl" TEXT NOT NULL,
    "originalUrl" TEXT NOT NULL,
    "externalId" TEXT,
    "title" TEXT NOT NULL,
    "normalizedTitle" TEXT NOT NULL,
    "author" TEXT,
    "description" TEXT,
    "language" TEXT NOT NULL DEFAULT 'en',
    "publishedAt" TIMESTAMPTZ(3),
    "discoveredAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "status" "ArticleStatus" NOT NULL DEFAULT 'DISCOVERED',
    "isRelevant" BOOLEAN NOT NULL DEFAULT false,
    "relevanceScore" DECIMAL(5,2),
    "relevanceReason" TEXT,
    "rejectionReason" TEXT,
    "contentHash" TEXT,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sourceId" TEXT NOT NULL,
    "sourceRunId" TEXT,
    "duplicateOfId" TEXT,

    CONSTRAINT "Article_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ArticleVersion" (
    "id" TEXT NOT NULL,
    "versionNumber" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "publisher" TEXT NOT NULL,
    "canonicalUrl" TEXT NOT NULL,
    "author" TEXT,
    "publishedAt" TIMESTAMPTZ(3),
    "content" TEXT,
    "contentHash" TEXT,
    "metadata" JSONB,
    "capturedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "articleId" TEXT NOT NULL,

    CONSTRAINT "ArticleVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ArticleProcessingRun" (
    "id" TEXT NOT NULL,
    "stage" TEXT NOT NULL,
    "status" "RunStatus" NOT NULL DEFAULT 'QUEUED',
    "result" JSONB,
    "startedAt" TIMESTAMPTZ(3),
    "completedAt" TIMESTAMPTZ(3),
    "errorMessage" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "articleVersionId" TEXT NOT NULL,

    CONSTRAINT "ArticleProcessingRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Category" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "description" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "parentId" TEXT,

    CONSTRAINT "Category_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ArticleCategory" (
    "id" TEXT NOT NULL,
    "confidence" DECIMAL(5,2),
    "ruleVersion" TEXT NOT NULL,
    "explanation" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "articleVersionId" TEXT NOT NULL,
    "categoryId" TEXT NOT NULL,

    CONSTRAINT "ArticleCategory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Entity" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "normalizedName" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "aliases" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "description" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Entity_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Development" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "summary" TEXT,
    "isRegulatory" BOOLEAN NOT NULL DEFAULT false,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "firstReportedAt" TIMESTAMPTZ(3) NOT NULL,
    "lastUpdatedAt" TIMESTAMPTZ(3),
    "eventDate" DATE,
    "relevanceScore" DECIMAL(5,2),
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "primaryCategoryId" TEXT,

    CONSTRAINT "Development_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DevelopmentArticle" (
    "id" TEXT NOT NULL,
    "isPrimary" BOOLEAN NOT NULL DEFAULT false,
    "relationship" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "developmentId" TEXT NOT NULL,
    "articleId" TEXT NOT NULL,

    CONSTRAINT "DevelopmentArticle_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ArticleEntity" (
    "id" TEXT NOT NULL,
    "role" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "articleId" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,

    CONSTRAINT "ArticleEntity_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DevelopmentEntity" (
    "id" TEXT NOT NULL,
    "role" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "developmentId" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,

    CONSTRAINT "DevelopmentEntity_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ScoreHistory" (
    "id" TEXT NOT NULL,
    "score" DECIMAL(5,2) NOT NULL,
    "components" JSONB NOT NULL,
    "scoringVersion" TEXT NOT NULL,
    "explanation" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "developmentId" TEXT NOT NULL,

    CONSTRAINT "ScoreHistory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Fact" (
    "id" TEXT NOT NULL,
    "statement" TEXT NOT NULL,
    "subject" TEXT,
    "predicate" TEXT,
    "objectValue" TEXT,
    "numericValue" DECIMAL(24,8),
    "unit" TEXT,
    "currency" TEXT,
    "announcedAt" TIMESTAMPTZ(3),
    "effectiveAt" TIMESTAMPTZ(3),
    "status" "FactStatus" NOT NULL DEFAULT 'UNVERIFIED',
    "confidence" DECIMAL(5,2),
    "extractedBy" "AIProvider",
    "revision" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "developmentId" TEXT,

    CONSTRAINT "Fact_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FactEvidence" (
    "id" TEXT NOT NULL,
    "supports" BOOLEAN,
    "evidenceType" TEXT NOT NULL,
    "excerpt" TEXT,
    "location" TEXT,
    "capturedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "factId" TEXT NOT NULL,
    "articleVersionId" TEXT NOT NULL,

    CONSTRAINT "FactEvidence_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FactReview" (
    "id" TEXT NOT NULL,
    "reviewer" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "decision" "ReviewDecision" NOT NULL,
    "revision" INTEGER NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "factId" TEXT NOT NULL,
    "supportId" TEXT,

    CONSTRAINT "FactReview_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FactResolution" (
    "id" TEXT NOT NULL,
    "factId" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewId" TEXT NOT NULL,
    "evidenceId" TEXT NOT NULL,

    CONSTRAINT "FactResolution_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RegulatoryUpdate" (
    "id" TEXT NOT NULL,
    "authority" TEXT NOT NULL,
    "referenceNumber" TEXT,
    "title" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "summary" TEXT,
    "status" "RegulatoryStatus" NOT NULL,
    "officialDocumentUrl" TEXT,
    "publishedAt" TIMESTAMPTZ(3),
    "announcedAt" TIMESTAMPTZ(3),
    "effectiveDate" DATE,
    "complianceDeadline" DATE,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "developmentId" TEXT,
    "predecessorId" TEXT,

    CONSTRAINT "RegulatoryUpdate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RegulatoryStatusHistory" (
    "id" TEXT NOT NULL,
    "previousStatus" "RegulatoryStatus",
    "newStatus" "RegulatoryStatus" NOT NULL,
    "reason" TEXT,
    "changedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "regulatoryUpdateId" TEXT NOT NULL,
    "articleVersionId" TEXT NOT NULL,

    CONSTRAINT "RegulatoryStatusHistory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AIExecution" (
    "id" TEXT NOT NULL,
    "provider" "AIProvider" NOT NULL,
    "operation" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "status" "AIStatus" NOT NULL,
    "entityType" TEXT,
    "entityId" TEXT,
    "promptVersion" TEXT,
    "inputTokens" INTEGER NOT NULL DEFAULT 0,
    "outputTokens" INTEGER NOT NULL DEFAULT 0,
    "latencyMs" INTEGER,
    "fallbackUsed" BOOLEAN NOT NULL DEFAULT false,
    "errorMessage" TEXT,
    "requestHash" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AIExecution_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AIUsage" (
    "id" TEXT NOT NULL,
    "provider" "AIProvider" NOT NULL,
    "model" TEXT NOT NULL,
    "usageDate" DATE NOT NULL,
    "requestCount" INTEGER NOT NULL DEFAULT 0,
    "successCount" INTEGER NOT NULL DEFAULT 0,
    "failureCount" INTEGER NOT NULL DEFAULT 0,
    "inputTokens" BIGINT NOT NULL DEFAULT 0,
    "outputTokens" BIGINT NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AIUsage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "JobExecution" (
    "id" TEXT NOT NULL,
    "jobType" "JobType" NOT NULL,
    "status" "RunStatus" NOT NULL DEFAULT 'QUEUED',
    "trigger" "JobTrigger" NOT NULL DEFAULT 'SCHEDULED',
    "idempotencyKey" TEXT NOT NULL,
    "attemptCount" INTEGER NOT NULL DEFAULT 0,
    "maxAttempts" INTEGER NOT NULL DEFAULT 3,
    "input" JSONB,
    "result" JSONB,
    "startedAt" TIMESTAMPTZ(3),
    "completedAt" TIMESTAMPTZ(3),
    "errorMessage" TEXT,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "JobExecution_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "JobAttempt" (
    "id" TEXT NOT NULL,
    "attemptNumber" INTEGER NOT NULL,
    "status" "RunStatus" NOT NULL,
    "metadata" JSONB,
    "startedAt" TIMESTAMPTZ(3),
    "completedAt" TIMESTAMPTZ(3),
    "errorMessage" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "jobExecutionId" TEXT NOT NULL,

    CONSTRAINT "JobAttempt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Report" (
    "id" TEXT NOT NULL,
    "type" "ReportType" NOT NULL,
    "periodStart" DATE NOT NULL,
    "periodEnd" DATE NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Report_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReportRevision" (
    "id" TEXT NOT NULL,
    "revisionNumber" INTEGER NOT NULL,
    "status" "ReportStatus" NOT NULL DEFAULT 'DRAFT',
    "title" TEXT NOT NULL,
    "executiveSummary" TEXT,
    "content" JSONB NOT NULL,
    "pdfStorageUrl" TEXT,
    "contentHash" TEXT,
    "publishedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reportId" TEXT NOT NULL,

    CONSTRAINT "ReportRevision_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReportArticle" (
    "id" TEXT NOT NULL,
    "snapshot" JSONB,
    "section" TEXT,
    "position" INTEGER NOT NULL DEFAULT 0,
    "relevanceScore" DECIMAL(5,2),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reportRevisionId" TEXT NOT NULL,
    "articleId" TEXT NOT NULL,
    "articleVersionId" TEXT NOT NULL,

    CONSTRAINT "ReportArticle_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EmailOutbox" (
    "id" TEXT NOT NULL,
    "recipient" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "status" "EmailStatus" NOT NULL DEFAULT 'PENDING',
    "idempotencyKey" TEXT NOT NULL,
    "scheduledAt" TIMESTAMPTZ(3),
    "sentAt" TIMESTAMPTZ(3),
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reportRevisionId" TEXT NOT NULL,

    CONSTRAINT "EmailOutbox_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EmailDelivery" (
    "id" TEXT NOT NULL,
    "attemptNumber" INTEGER NOT NULL,
    "status" "EmailStatus" NOT NULL,
    "messageId" TEXT,
    "response" JSONB,
    "startedAt" TIMESTAMPTZ(3),
    "completedAt" TIMESTAMPTZ(3),
    "errorMessage" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "outboxId" TEXT NOT NULL,

    CONSTRAINT "EmailDelivery_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AppSetting" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "description" TEXT,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AppSetting_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SystemEvent" (
    "id" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "entityType" TEXT,
    "entityId" TEXT,
    "severity" TEXT NOT NULL DEFAULT 'INFO',
    "message" TEXT NOT NULL,
    "metadata" JSONB,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SystemEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Source_slug_key" ON "Source"("slug");

-- CreateIndex
CREATE INDEX "Source_status_pollingEnabled_idx" ON "Source"("status", "pollingEnabled");

-- CreateIndex
CREATE INDEX "SourceRun_sourceId_startedAt_idx" ON "SourceRun"("sourceId", "startedAt");

-- CreateIndex
CREATE INDEX "SourceRun_sourceId_idx" ON "SourceRun"("sourceId");

-- CreateIndex
CREATE INDEX "IngestionCursor_sourceId_idx" ON "IngestionCursor"("sourceId");

-- CreateIndex
CREATE UNIQUE INDEX "IngestionCursor_sourceId_key" ON "IngestionCursor"("sourceId");

-- CreateIndex
CREATE INDEX "Article_sourceId_publishedAt_idx" ON "Article"("sourceId", "publishedAt");

-- CreateIndex
CREATE INDEX "Article_status_publishedAt_idx" ON "Article"("status", "publishedAt");

-- CreateIndex
CREATE INDEX "Article_contentHash_idx" ON "Article"("contentHash");

-- CreateIndex
CREATE INDEX "Article_normalizedTitle_idx" ON "Article"("normalizedTitle");

-- CreateIndex
CREATE INDEX "Article_sourceId_idx" ON "Article"("sourceId");

-- CreateIndex
CREATE INDEX "Article_sourceRunId_idx" ON "Article"("sourceRunId");

-- CreateIndex
CREATE INDEX "Article_duplicateOfId_idx" ON "Article"("duplicateOfId");

-- CreateIndex
CREATE UNIQUE INDEX "Article_sourceId_canonicalUrl_key" ON "Article"("sourceId", "canonicalUrl");

-- CreateIndex
CREATE INDEX "ArticleVersion_articleId_idx" ON "ArticleVersion"("articleId");

-- CreateIndex
CREATE UNIQUE INDEX "ArticleVersion_articleId_versionNumber_key" ON "ArticleVersion"("articleId", "versionNumber");

-- CreateIndex
CREATE UNIQUE INDEX "ArticleVersion_id_articleId_key" ON "ArticleVersion"("id", "articleId");

-- CreateIndex
CREATE INDEX "ArticleProcessingRun_articleVersionId_stage_idx" ON "ArticleProcessingRun"("articleVersionId", "stage");

-- CreateIndex
CREATE INDEX "ArticleProcessingRun_articleVersionId_idx" ON "ArticleProcessingRun"("articleVersionId");

-- CreateIndex
CREATE UNIQUE INDEX "Category_slug_key" ON "Category"("slug");

-- CreateIndex
CREATE INDEX "Category_parentId_idx" ON "Category"("parentId");

-- CreateIndex
CREATE INDEX "ArticleCategory_articleVersionId_idx" ON "ArticleCategory"("articleVersionId");

-- CreateIndex
CREATE INDEX "ArticleCategory_categoryId_idx" ON "ArticleCategory"("categoryId");

-- CreateIndex
CREATE UNIQUE INDEX "ArticleCategory_articleVersionId_categoryId_ruleVersion_key" ON "ArticleCategory"("articleVersionId", "categoryId", "ruleVersion");

-- CreateIndex
CREATE UNIQUE INDEX "Entity_normalizedName_entityType_key" ON "Entity"("normalizedName", "entityType");

-- CreateIndex
CREATE INDEX "Development_status_relevanceScore_idx" ON "Development"("status", "relevanceScore");

-- CreateIndex
CREATE INDEX "Development_primaryCategoryId_idx" ON "Development"("primaryCategoryId");

-- CreateIndex
CREATE INDEX "DevelopmentArticle_developmentId_idx" ON "DevelopmentArticle"("developmentId");

-- CreateIndex
CREATE INDEX "DevelopmentArticle_articleId_idx" ON "DevelopmentArticle"("articleId");

-- CreateIndex
CREATE UNIQUE INDEX "DevelopmentArticle_developmentId_articleId_key" ON "DevelopmentArticle"("developmentId", "articleId");

-- CreateIndex
CREATE INDEX "ArticleEntity_articleId_idx" ON "ArticleEntity"("articleId");

-- CreateIndex
CREATE INDEX "ArticleEntity_entityId_idx" ON "ArticleEntity"("entityId");

-- CreateIndex
CREATE UNIQUE INDEX "ArticleEntity_articleId_entityId_key" ON "ArticleEntity"("articleId", "entityId");

-- CreateIndex
CREATE INDEX "DevelopmentEntity_developmentId_idx" ON "DevelopmentEntity"("developmentId");

-- CreateIndex
CREATE INDEX "DevelopmentEntity_entityId_idx" ON "DevelopmentEntity"("entityId");

-- CreateIndex
CREATE UNIQUE INDEX "DevelopmentEntity_developmentId_entityId_key" ON "DevelopmentEntity"("developmentId", "entityId");

-- CreateIndex
CREATE INDEX "ScoreHistory_developmentId_idx" ON "ScoreHistory"("developmentId");

-- CreateIndex
CREATE INDEX "Fact_status_createdAt_idx" ON "Fact"("status", "createdAt");

-- CreateIndex
CREATE INDEX "Fact_developmentId_idx" ON "Fact"("developmentId");

-- CreateIndex
CREATE INDEX "FactEvidence_factId_idx" ON "FactEvidence"("factId");

-- CreateIndex
CREATE INDEX "FactEvidence_articleVersionId_idx" ON "FactEvidence"("articleVersionId");

-- CreateIndex
CREATE UNIQUE INDEX "FactEvidence_id_factId_key" ON "FactEvidence"("id", "factId");

-- CreateIndex
CREATE INDEX "FactReview_factId_idx" ON "FactReview"("factId");

-- CreateIndex
CREATE INDEX "FactReview_supportId_idx" ON "FactReview"("supportId");

-- CreateIndex
CREATE UNIQUE INDEX "FactReview_factId_revision_key" ON "FactReview"("factId", "revision");

-- CreateIndex
CREATE UNIQUE INDEX "FactReview_id_factId_key" ON "FactReview"("id", "factId");

-- CreateIndex
CREATE INDEX "FactResolution_reviewId_idx" ON "FactResolution"("reviewId");

-- CreateIndex
CREATE INDEX "FactResolution_evidenceId_idx" ON "FactResolution"("evidenceId");

-- CreateIndex
CREATE UNIQUE INDEX "FactResolution_reviewId_evidenceId_key" ON "FactResolution"("reviewId", "evidenceId");

-- CreateIndex
CREATE INDEX "RegulatoryUpdate_authority_referenceNumber_idx" ON "RegulatoryUpdate"("authority", "referenceNumber");

-- CreateIndex
CREATE INDEX "RegulatoryUpdate_effectiveDate_idx" ON "RegulatoryUpdate"("effectiveDate");

-- CreateIndex
CREATE INDEX "RegulatoryUpdate_developmentId_idx" ON "RegulatoryUpdate"("developmentId");

-- CreateIndex
CREATE INDEX "RegulatoryUpdate_predecessorId_idx" ON "RegulatoryUpdate"("predecessorId");

-- CreateIndex
CREATE INDEX "RegulatoryStatusHistory_regulatoryUpdateId_idx" ON "RegulatoryStatusHistory"("regulatoryUpdateId");

-- CreateIndex
CREATE INDEX "RegulatoryStatusHistory_articleVersionId_idx" ON "RegulatoryStatusHistory"("articleVersionId");

-- CreateIndex
CREATE INDEX "AIExecution_provider_createdAt_idx" ON "AIExecution"("provider", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "AIUsage_provider_model_usageDate_key" ON "AIUsage"("provider", "model", "usageDate");

-- CreateIndex
CREATE UNIQUE INDEX "JobExecution_idempotencyKey_key" ON "JobExecution"("idempotencyKey");

-- CreateIndex
CREATE INDEX "JobExecution_status_createdAt_idx" ON "JobExecution"("status", "createdAt");

-- CreateIndex
CREATE INDEX "JobAttempt_jobExecutionId_idx" ON "JobAttempt"("jobExecutionId");

-- CreateIndex
CREATE UNIQUE INDEX "JobAttempt_jobExecutionId_attemptNumber_key" ON "JobAttempt"("jobExecutionId", "attemptNumber");

-- CreateIndex
CREATE UNIQUE INDEX "Report_type_periodStart_periodEnd_key" ON "Report"("type", "periodStart", "periodEnd");

-- CreateIndex
CREATE INDEX "ReportRevision_status_publishedAt_idx" ON "ReportRevision"("status", "publishedAt");

-- CreateIndex
CREATE INDEX "ReportRevision_reportId_idx" ON "ReportRevision"("reportId");

-- CreateIndex
CREATE UNIQUE INDEX "ReportRevision_reportId_revisionNumber_key" ON "ReportRevision"("reportId", "revisionNumber");

-- CreateIndex
CREATE INDEX "ReportArticle_reportRevisionId_idx" ON "ReportArticle"("reportRevisionId");

-- CreateIndex
CREATE INDEX "ReportArticle_articleId_idx" ON "ReportArticle"("articleId");

-- CreateIndex
CREATE INDEX "ReportArticle_articleVersionId_idx" ON "ReportArticle"("articleVersionId");

-- CreateIndex
CREATE UNIQUE INDEX "ReportArticle_reportRevisionId_articleId_key" ON "ReportArticle"("reportRevisionId", "articleId");

-- CreateIndex
CREATE UNIQUE INDEX "EmailOutbox_idempotencyKey_key" ON "EmailOutbox"("idempotencyKey");

-- CreateIndex
CREATE INDEX "EmailOutbox_status_scheduledAt_idx" ON "EmailOutbox"("status", "scheduledAt");

-- CreateIndex
CREATE INDEX "EmailOutbox_reportRevisionId_idx" ON "EmailOutbox"("reportRevisionId");

-- CreateIndex
CREATE INDEX "EmailDelivery_outboxId_idx" ON "EmailDelivery"("outboxId");

-- CreateIndex
CREATE UNIQUE INDEX "EmailDelivery_outboxId_attemptNumber_key" ON "EmailDelivery"("outboxId", "attemptNumber");

-- CreateIndex
CREATE UNIQUE INDEX "AppSetting_key_key" ON "AppSetting"("key");

-- CreateIndex
CREATE INDEX "SystemEvent_eventType_createdAt_idx" ON "SystemEvent"("eventType", "createdAt");

-- AddForeignKey
ALTER TABLE "SourceRun" ADD CONSTRAINT "SourceRun_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "Source"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "IngestionCursor" ADD CONSTRAINT "IngestionCursor_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "Source"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Article" ADD CONSTRAINT "Article_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "Source"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Article" ADD CONSTRAINT "Article_sourceRunId_fkey" FOREIGN KEY ("sourceRunId") REFERENCES "SourceRun"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Article" ADD CONSTRAINT "Article_duplicateOfId_fkey" FOREIGN KEY ("duplicateOfId") REFERENCES "Article"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ArticleVersion" ADD CONSTRAINT "ArticleVersion_articleId_fkey" FOREIGN KEY ("articleId") REFERENCES "Article"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ArticleProcessingRun" ADD CONSTRAINT "ArticleProcessingRun_articleVersionId_fkey" FOREIGN KEY ("articleVersionId") REFERENCES "ArticleVersion"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Category" ADD CONSTRAINT "Category_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "Category"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ArticleCategory" ADD CONSTRAINT "ArticleCategory_articleVersionId_fkey" FOREIGN KEY ("articleVersionId") REFERENCES "ArticleVersion"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ArticleCategory" ADD CONSTRAINT "ArticleCategory_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "Category"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Development" ADD CONSTRAINT "Development_primaryCategoryId_fkey" FOREIGN KEY ("primaryCategoryId") REFERENCES "Category"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "DevelopmentArticle" ADD CONSTRAINT "DevelopmentArticle_developmentId_fkey" FOREIGN KEY ("developmentId") REFERENCES "Development"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "DevelopmentArticle" ADD CONSTRAINT "DevelopmentArticle_articleId_fkey" FOREIGN KEY ("articleId") REFERENCES "Article"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ArticleEntity" ADD CONSTRAINT "ArticleEntity_articleId_fkey" FOREIGN KEY ("articleId") REFERENCES "Article"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ArticleEntity" ADD CONSTRAINT "ArticleEntity_entityId_fkey" FOREIGN KEY ("entityId") REFERENCES "Entity"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "DevelopmentEntity" ADD CONSTRAINT "DevelopmentEntity_developmentId_fkey" FOREIGN KEY ("developmentId") REFERENCES "Development"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "DevelopmentEntity" ADD CONSTRAINT "DevelopmentEntity_entityId_fkey" FOREIGN KEY ("entityId") REFERENCES "Entity"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ScoreHistory" ADD CONSTRAINT "ScoreHistory_developmentId_fkey" FOREIGN KEY ("developmentId") REFERENCES "Development"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Fact" ADD CONSTRAINT "Fact_developmentId_fkey" FOREIGN KEY ("developmentId") REFERENCES "Development"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "FactEvidence" ADD CONSTRAINT "FactEvidence_factId_fkey" FOREIGN KEY ("factId") REFERENCES "Fact"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "FactEvidence" ADD CONSTRAINT "FactEvidence_articleVersionId_fkey" FOREIGN KEY ("articleVersionId") REFERENCES "ArticleVersion"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "FactReview" ADD CONSTRAINT "FactReview_factId_fkey" FOREIGN KEY ("factId") REFERENCES "Fact"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "FactReview" ADD CONSTRAINT "FactReview_supportId_fkey" FOREIGN KEY ("supportId") REFERENCES "FactEvidence"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "FactResolution" ADD CONSTRAINT "FactResolution_reviewId_fkey" FOREIGN KEY ("reviewId") REFERENCES "FactReview"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "FactResolution" ADD CONSTRAINT "FactResolution_evidenceId_fkey" FOREIGN KEY ("evidenceId") REFERENCES "FactEvidence"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "RegulatoryUpdate" ADD CONSTRAINT "RegulatoryUpdate_developmentId_fkey" FOREIGN KEY ("developmentId") REFERENCES "Development"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "RegulatoryUpdate" ADD CONSTRAINT "RegulatoryUpdate_predecessorId_fkey" FOREIGN KEY ("predecessorId") REFERENCES "RegulatoryUpdate"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "RegulatoryStatusHistory" ADD CONSTRAINT "RegulatoryStatusHistory_regulatoryUpdateId_fkey" FOREIGN KEY ("regulatoryUpdateId") REFERENCES "RegulatoryUpdate"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "RegulatoryStatusHistory" ADD CONSTRAINT "RegulatoryStatusHistory_articleVersionId_fkey" FOREIGN KEY ("articleVersionId") REFERENCES "ArticleVersion"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "JobAttempt" ADD CONSTRAINT "JobAttempt_jobExecutionId_fkey" FOREIGN KEY ("jobExecutionId") REFERENCES "JobExecution"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ReportRevision" ADD CONSTRAINT "ReportRevision_reportId_fkey" FOREIGN KEY ("reportId") REFERENCES "Report"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ReportArticle" ADD CONSTRAINT "ReportArticle_reportRevisionId_fkey" FOREIGN KEY ("reportRevisionId") REFERENCES "ReportRevision"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ReportArticle" ADD CONSTRAINT "ReportArticle_articleId_fkey" FOREIGN KEY ("articleId") REFERENCES "Article"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ReportArticle" ADD CONSTRAINT "ReportArticle_articleVersionId_fkey" FOREIGN KEY ("articleVersionId") REFERENCES "ArticleVersion"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "EmailOutbox" ADD CONSTRAINT "EmailOutbox_reportRevisionId_fkey" FOREIGN KEY ("reportRevisionId") REFERENCES "ReportRevision"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "EmailDelivery" ADD CONSTRAINT "EmailDelivery_outboxId_fkey" FOREIGN KEY ("outboxId") REFERENCES "EmailOutbox"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

