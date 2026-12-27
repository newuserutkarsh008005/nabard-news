export function dashboardRepository(client) {
  return {
    developments({ limit, status, since, until }) {
      const articleWindow = since || until ? { article: { publishedAt: { ...(since ? { gte: new Date(since) } : {}), ...(until ? { lt: new Date(until) } : {}) } } } : null
      return client.development.findMany({
        where: { status, ...(articleWindow ? { developmentArticle_development: { some: articleWindow } } : {}) }, take: limit,
        orderBy: [{ relevanceScore: 'desc' }, { lastUpdatedAt: 'desc' }, { id: 'asc' }],
        select: {
          id: true, title: true, summary: true, status: true, relevanceScore: true,
          isRegulatory: true, firstReportedAt: true, lastUpdatedAt: true,
          primaryCategory: { select: { name: true, slug: true } },
          developmentArticle_development: {
            ...(articleWindow ? { where: articleWindow } : {}),
            orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }],
            select: {
              isPrimary: true, relationship: true,
              article: { select: { id: true, title: true, canonicalUrl: true, publishedAt: true, source: { select: { name: true } } } }
            }
          }
        }
      })
    },
    development(id) {
      return client.development.findUnique({
        where: { id },
        select: {
          id: true, title: true, summary: true, isRegulatory: true, status: true,
          relevanceScore: true, firstReportedAt: true, lastUpdatedAt: true, eventDate: true,
          primaryCategory: { select: { name: true, slug: true } },
          developmentArticle_development: {
            orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }],
            select: {
              isPrimary: true, relationship: true, createdAt: true,
              article: { select: {
                id: true, title: true, canonicalUrl: true, publishedAt: true, description: true,
                source: { select: { name: true, type: true, contentPermission: true } },
                articleVersion_article: { orderBy: { versionNumber: 'desc' }, take: 1, select: { content: true, metadata: true } }
              } }
            }
          },
          fact_development: {
            select: {
              id: true, statement: true, status: true, numericValue: true, unit: true,
              currency: true, announcedAt: true, effectiveAt: true,
              factEvidence_fact: {
                select: {
                  id: true, supports: true, evidenceType: true, excerpt: true,
                  articleVersion: { select: { publisher: true, canonicalUrl: true, capturedAt: true } }
                }
              }
            }
          },
          regulatoryUpdate_development: {
            select: {
              id: true, authority: true, referenceNumber: true, title: true, status: true,
              publishedAt: true, effectiveDate: true, complianceDeadline: true, officialDocumentUrl: true,
              regulatoryStatusHistory_regulatoryUpdate: {
                orderBy: { changedAt: 'asc' },
                select: { previousStatus: true, newStatus: true, changedAt: true, reason: true }
              }
            }
          },
          scoreHistory_development: {
            orderBy: { createdAt: 'desc' }, take: 10,
            select: { score: true, components: true, scoringVersion: true, explanation: true, createdAt: true }
          }
        }
      })
    },
    regulations({ limit, status, authority }) {
      return client.regulatoryUpdate.findMany({
        where: { ...(status ? { status } : {}), ...(authority ? { authority: { contains: authority, mode: 'insensitive' } } : {}) },
        take: limit, orderBy: [{ effectiveDate: 'asc' }, { publishedAt: 'desc' }, { id: 'asc' }],
        select: {
          id: true, authority: true, referenceNumber: true, title: true, category: true,
          summary: true, status: true, publishedAt: true, announcedAt: true, effectiveDate: true,
          complianceDeadline: true, officialDocumentUrl: true, predecessorId: true
        }
      })
    },
    facts({ limit, status, subject }) {
      return client.fact.findMany({
        where: { ...(status ? { status } : {}), ...(subject ? { subject: { contains: subject, mode: 'insensitive' } } : {}) },
        take: limit, orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
        select: {
          id: true, statement: true, status: true, subject: true, predicate: true, objectValue: true,
          numericValue: true, unit: true, currency: true, confidence: true, revision: true, createdAt: true, updatedAt: true,
          factEvidence_fact: {
            select: {
              id: true, supports: true, evidenceType: true, excerpt: true,
              articleVersion: { select: { publisher: true, canonicalUrl: true, capturedAt: true } }
            }
          },
          factReview_fact: { orderBy: { createdAt: 'desc' }, take: 1, select: { reviewer: true, decision: true, reason: true, createdAt: true } }
        }
      })
    },
    jobs(limit) {
      return client.jobExecution.findMany({
        take: limit, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        select: { id: true, jobType: true, status: true, trigger: true, attemptCount: true, maxAttempts: true, createdAt: true, startedAt: true, completedAt: true }
      })
    }
  }
}
