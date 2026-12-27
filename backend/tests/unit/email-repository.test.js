import { expect, it, vi } from 'vitest'
import { emailRepository } from '../../src/modules/email/email.repository.js'

it('claims delivery using only fields present in the Prisma schema', async () => {
  const tx = {
    $queryRaw: vi.fn(async () => []),
    emailOutbox: {
      findUnique: vi.fn(async () => ({ id: 'out1', status: 'PENDING', reportRevision: { report: { type: 'DAILY' } } })),
      update: vi.fn(async () => ({ id: 'out1', status: 'SENDING' }))
    },
    appSetting: { findUnique: vi.fn(async () => ({ value: true })) },
    emailDelivery: {
      count: vi.fn(async () => 0),
      create: vi.fn(async () => ({ id: 'delivery1' }))
    }
  }
  const at = new Date('2026-12-27T05:00:00Z')
  await expect(emailRepository(tx).claim('out1', at)).resolves.toMatchObject({ deliveryId: 'delivery1' })
  expect(tx.emailOutbox.update).toHaveBeenCalledWith({ where: { id: 'out1' }, data: { status: 'SENDING' } })
  expect(tx.emailDelivery.create).toHaveBeenCalledWith({ data: { outboxId: 'out1', attemptNumber: 1, status: 'SENDING', startedAt: at } })
})

it('finds and reconciles stale deliveries using EmailDelivery timestamps and fields', async () => {
  const tx = {
    emailOutbox: { findMany: vi.fn(async () => [{ id: 'out1' }]), update: vi.fn(async () => ({ id: 'out1', status: 'UNKNOWN' })) },
    emailDelivery: { updateMany: vi.fn(async () => ({ count: 1 })) }
  }
  const repository = emailRepository(tx)
  const cutoff = new Date('2026-12-27T04:00:00Z')
  await repository.staleSending(cutoff)
  expect(tx.emailOutbox.findMany).toHaveBeenCalledWith({ where: { status: 'SENDING', emailDelivery_outbox: { some: { status: 'SENDING', startedAt: { lt: cutoff } } } }, select: { id: true } })
  await repository.markUnknown('out1', new Date('2026-12-27T05:00:00Z'))
  expect(tx.emailOutbox.update).toHaveBeenCalledWith({ where: { id: 'out1' }, data: { status: 'UNKNOWN' } })
})
