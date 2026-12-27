import { expect, it, vi } from 'vitest'
import { regulatoryService } from '../../src/modules/regulations/regulatory.service.js'

const base = { articleVersionId: 'v1', authority: 'Reserve Bank of India', referenceNumber: 'RBI/2026/1', title: 'New lending directions', category: 'Banking', status: 'DRAFT' }

function setup(sourceType = 'OFFICIAL') {
  const state = { update: { id: 'r1', status: 'DRAFT' }, created: [], history: [] }
  const repo = {
    version: vi.fn(async () => ({ canonicalUrl: 'https://rbi.org.in/document', article: { source: { type: sourceType } } })),
    create: vi.fn(async data => { state.created.push(data); return { id: 'r1', ...data } }),
    history: vi.fn(async data => state.history.push(data)),
    lock: vi.fn(async () => state.update),
    transition: vi.fn(async data => { state.history.push(data); state.update.status = data.status; return { ...state.update } })
  }
  return { service: regulatoryService({ write: work => work(repo) }), repo, state }
}

it('requires an official capture and records initial status history', async () => {
  const { service, repo, state } = setup()
  await service.create(base)
  expect(repo.create).toHaveBeenCalledWith(expect.objectContaining({ officialDocumentUrl: 'https://rbi.org.in/document' }))
  expect(state.history[0]).toMatchObject({ newStatus: 'DRAFT', articleVersionId: 'v1' })
  await expect(setup('NEWS').service.create(base)).rejects.toMatchObject({ code: 'OFFICIAL_EVIDENCE_REQUIRED' })
})

it('requires official evidence for transition and keeps drafts distinct from effective rules', async () => {
  const { service, repo } = setup()
  await expect(service.transition({ id: 'r1', articleVersionId: 'v1', status: 'EFFECTIVE', reason: 'Notice became effective' })).rejects.toMatchObject({ code: 'INVALID_REGULATORY_TRANSITION' })
  await expect(service.transition({ id: 'r1', articleVersionId: 'v1', status: 'APPROVED', reason: 'Approval published' })).resolves.toMatchObject({ status: 'APPROVED' })
  expect(repo.transition).toHaveBeenCalledWith(expect.objectContaining({ previousStatus: 'DRAFT' }))
})

it('requires predecessor for superseding and validates secure document links', async () => {
  const setupResult = setup()
  setupResult.state.update.status = 'EFFECTIVE'
  await expect(setupResult.service.transition({ id: 'r1', articleVersionId: 'v1', status: 'SUPERSEDED', reason: 'Replaced by later rules' })).rejects.toMatchObject({ code: 'PREDECESSOR_REQUIRED' })
  await expect(setup().service.create({ ...base, officialDocumentUrl: 'http://unsafe.invalid/a' })).rejects.toMatchObject({ code: 'INVALID_INPUT' })
})
