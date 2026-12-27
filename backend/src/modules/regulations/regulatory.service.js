import { z } from 'zod'
import { DomainError, parseInput } from '../../common/errors/domain-error.js'

const statuses = ['PROPOSED', 'DRAFT', 'APPROVED', 'NOTIFIED', 'EFFECTIVE', 'IMPLEMENTED', 'WITHDRAWN', 'SUPERSEDED']
const transitions = {
  PROPOSED: ['DRAFT', 'APPROVED', 'WITHDRAWN'],
  DRAFT: ['APPROVED', 'WITHDRAWN'],
  APPROVED: ['NOTIFIED', 'EFFECTIVE', 'WITHDRAWN'],
  NOTIFIED: ['EFFECTIVE', 'WITHDRAWN', 'SUPERSEDED'],
  EFFECTIVE: ['IMPLEMENTED', 'WITHDRAWN', 'SUPERSEDED'],
  IMPLEMENTED: ['SUPERSEDED'], WITHDRAWN: [], SUPERSEDED: []
}
const url = z.string().url().refine(value => {
  const parsed = new URL(value)
  return parsed.protocol === 'https:' && !parsed.username && !parsed.password
})
const dateInput = z.union([z.date(), z.iso.datetime().transform(value => new Date(value))]).nullable().default(null)
const calendarDateInput = z.union([z.date(), z.iso.date().transform(value => new Date(`${value}T00:00:00.000Z`))]).nullable().default(null)
const createSchema = z.strictObject({
  articleVersionId: z.string().trim().min(1), authority: z.string().trim().min(2).max(180),
  referenceNumber: z.string().trim().max(180).nullable().default(null),
  title: z.string().trim().min(8).max(500), category: z.string().trim().min(2).max(100),
  summary: z.string().trim().max(3000).nullable().default(null),
  status: z.enum(statuses), officialDocumentUrl: url.nullable().default(null),
  publishedAt: dateInput, announcedAt: dateInput,
  effectiveDate: calendarDateInput, complianceDeadline: calendarDateInput,
  developmentId: z.string().trim().min(1).nullable().default(null)
}).refine(value => !value.complianceDeadline || !value.effectiveDate || value.complianceDeadline >= value.effectiveDate, { path: ['complianceDeadline'], message: 'deadline must not precede effective date' })
const transitionSchema = z.strictObject({ id: z.string().trim().min(1), articleVersionId: z.string().trim().min(1), status: z.enum(statuses), reason: z.string().trim().min(3).max(1000), effectiveDate: calendarDateInput, complianceDeadline: calendarDateInput, predecessorId: z.string().trim().min(1).nullable().default(null) })

export function regulatoryService({ write }) {
  return {
    async create(input) {
      const data = parseInput(createSchema, input)
      return write(async repo => {
        const version = await repo.version(data.articleVersionId)
        if (!version || version.article.source.type !== 'OFFICIAL') throw new DomainError('OFFICIAL_EVIDENCE_REQUIRED')
        const update = await repo.create({ ...data, officialDocumentUrl: data.officialDocumentUrl ?? version.canonicalUrl })
        await repo.history({ regulatoryUpdateId: update.id, previousStatus: null, newStatus: data.status, articleVersionId: data.articleVersionId, reason: 'Initial capture' })
        return update
      })
    },
    async transition(input) {
      const data = parseInput(transitionSchema, input)
      return write(async repo => {
        const update = await repo.lock(data.id)
        if (!update) throw new DomainError('MISSING_RESOURCE')
        if (!transitions[update.status].includes(data.status)) throw new DomainError('INVALID_REGULATORY_TRANSITION')
        const version = await repo.version(data.articleVersionId)
        if (!version || version.article.source.type !== 'OFFICIAL') throw new DomainError('OFFICIAL_EVIDENCE_REQUIRED')
        if (data.status === 'SUPERSEDED' && !data.predecessorId) throw new DomainError('PREDECESSOR_REQUIRED')
        if (data.predecessorId && data.predecessorId === data.id) throw new DomainError('INVALID_PREDECESSOR')
        return repo.transition({ ...data, previousStatus: update.status })
      })
    }
  }
}
