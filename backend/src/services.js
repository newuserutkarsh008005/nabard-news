import { classificationRepository } from './modules/classification/classification.repository.js'
import { classificationService } from './modules/classification/classification.service.js'
import { collectionRepository } from './modules/collection/collection.repository.js'
import { collectionService } from './modules/collection/collection.service.js'
import { sourceRepository } from './modules/sources/source.repository.js'
import { sourceService } from './modules/sources/source.service.js'
import { adapterRegistry } from './modules/sources/adapter-registry.js'
import { databaseCall, transaction } from './database/transaction.js'
import { articleRepository } from './modules/articles/article.repository.js'
import { articleService } from './modules/articles/article.service.js'
import { factRepository } from './modules/facts/fact.repository.js'
import { factService } from './modules/facts/fact.service.js'
import { reportRepository } from './modules/reports/report.repository.js'
import { reportService } from './modules/reports/report.service.js'
import { upsertUsage } from './modules/usage/usage.repository.js'
import { recordUsage } from './modules/usage/usage.service.js'
import { developmentRepository } from './modules/developments/development.repository.js'
import { clusterService } from './modules/developments/cluster.js'
import { aiService, defaultRuleBased } from './modules/ai/ai.service.js'
import { regulatoryRepository } from './modules/regulations/regulatory.repository.js'
import { regulatoryService } from './modules/regulations/regulatory.service.js'
import { rankingRepository } from './modules/ranking/ranking.repository.js'
import { rankingService } from './modules/ranking/ranking.service.js'
import { compilerRepository } from './modules/reports/compiler.repository.js'
import { reportCompilerService } from './modules/reports/compiler.service.js'
import { emailRepository } from './modules/email/email.repository.js'
import { emailService } from './modules/email/email.service.js'
import { reportReadRepository } from './modules/reports/read.repository.js'
import { reportReadService } from './modules/reports/read.service.js'
import { aiRepository } from './modules/ai/ai.repository.js'
import { jobRepository } from './modules/jobs/job.repository.js'
import { jobService } from './modules/jobs/job.service.js'
import { pdfService } from './modules/reports/pdf.service.js'
import { settingsRepository } from './modules/settings/settings.repository.js'
import { settingsService } from './modules/settings/settings.service.js'
import { dashboardRepository } from './modules/dashboard/dashboard.repository.js'
import { dashboardService } from './modules/dashboard/dashboard.service.js'
import { readerRepository } from './modules/reader/reader.repository.js'
import { readerService } from './modules/reader/reader.service.js'

export function createServices(client, { now, adapters = [], aiProviders = [], onAIExecution, emailTransport, emailSender, reportRecipient } = {}) {
  const articles = articleRepository(client)
  const pdf = pdfService()
  const registry = adapterRegistry(adapters)
  const developments = developmentRepository(client)
  const recordAI = async record => {
    await transaction(client, aiRepository, repo => repo.record(record))
    if (onAIExecution) await onAIExecution(record)
  }
  const ai = aiService({ providers: aiProviders, ruleBased: defaultRuleBased, onExecution: recordAI, now })
  const sources = sourceService({
    read: work => databaseCall(() => work(sourceRepository(client))),
    // A single-row insert is atomic by itself; avoid an interactive transaction around Neon wake-up.
    create: work => databaseCall(() => work(sourceRepository(client))),
    // Neon can take several seconds to resume a free-tier compute instance.
    write: work => transaction(client, sourceRepository, work, { timeout: 15000 }),
    registry, now
  })
  return {
    sources,
    classification: classificationService({
      read: work => databaseCall(() => work(classificationRepository(client))),
      write: work => transaction(client, classificationRepository, work, { timeout: 15000 }),
      now
    }),
    collection: collectionService({
      sources, now,
      write: work => transaction(client, collectionRepository, work, { timeout: 15000 })
    }),
    articles: articleService({
      get: id => databaseCall(() => articles.get(id)),
      list: options => databaseCall(() => articles.list(options))
    }),
    facts: factService(
      work => transaction(client, factRepository, work),
      { read: work => databaseCall(() => work(factRepository(client))), ai }
    ),
    reports: reportService(work => transaction(client, reportRepository, work, { isolationLevel: 'Serializable' }), now),
    usage: { increment: input => recordUsage(data => databaseCall(() => upsertUsage(client, data)), input) },
    developments: clusterService({ repository: developments, now }),
    ai,
    regulations: regulatoryService({ write: work => transaction(client, regulatoryRepository, work) }),
    ranking: rankingService({ read: work => databaseCall(() => work(rankingRepository(client))), write: work => transaction(client, rankingRepository, work), now }),
    reportCompiler: reportCompilerService({
      read: work => databaseCall(() => work(compilerRepository(client))),
      write: work => transaction(client, compilerRepository, work, { isolationLevel: 'Serializable' }), ai, now
    }),
    email: emailService({
      read: work => databaseCall(() => work(emailRepository(client))),
      write: work => transaction(client, emailRepository, work, { isolationLevel: 'Serializable' }),
      transport: emailTransport, sender: emailSender, reportRecipient,
      renderPdf: revision => pdf.render(revision), now
    }),
    reportRead: reportReadService(reportReadRepository(client)),
    jobs: jobService({
      read: work => databaseCall(() => work(jobRepository(client))),
      write: work => transaction(client, jobRepository, work, { timeout: 15000 }), now
    }),
    pdf,
    settings: settingsService({ read: work => databaseCall(() => work(settingsRepository(client))), write: work => transaction(client, settingsRepository, work) }),
    dashboard: dashboardService(dashboardRepository(client), { ai }),
    reader: readerService({
      dashboard: dashboardService(dashboardRepository(client), { ai }),
      reports: reportReadService(reportReadRepository(client)),
      repository: readerRepository(client),
      ai
    })
  }
}
