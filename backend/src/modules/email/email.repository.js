export function emailRepository(tx) {
  return {
    async publishedRevision(id) {
      return tx.reportRevision.findUnique({ where: { id }, include: { report: { select: { type: true, periodStart: true, periodEnd: true } } } })
    },
    setting(key) { return tx.appSetting.findUnique({ where: { key }, select: { value: true } }) },
    enqueue(data) { return tx.emailOutbox.upsert({ where: { idempotencyKey: data.idempotencyKey }, create: data, update: {} }) },
    pending(limit = 10) {
      return tx.emailOutbox.findMany({ where: { status: 'PENDING' }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], take: limit, select: { id: true } })
    },
    async claim(id, at) {
      await tx.$queryRaw`SELECT id FROM "EmailOutbox" WHERE id=${id} FOR UPDATE`
      const row = await tx.emailOutbox.findUnique({ where: { id }, include: { reportRevision: { include: { report: { select: { type: true } } } } } })
      if (!row || row.status !== 'PENDING') return null
      const settingKey = row.reportRevision.report.type === 'DAILY' ? 'dailyDeliveryEnabled' : 'weeklyDeliveryEnabled'
      const setting = await tx.appSetting.findUnique({ where: { key: settingKey }, select: { value: true } })
      if (setting?.value !== true) return null
      const count = await tx.emailDelivery.count({ where: { outboxId: id } })
      const attempt = count + 1
      await tx.emailOutbox.update({ where: { id }, data: { status: 'SENDING' } })
      const delivery = await tx.emailDelivery.create({ data: { outboxId: id, attemptNumber: attempt, status: 'SENDING', startedAt: at } })
      return { outbox: row, attempt, deliveryId: delivery.id }
    },
    async complete({ id, deliveryId, status, at, messageId }) {
      await tx.emailDelivery.update({ where: { id: deliveryId }, data: { status, completedAt: at, messageId: messageId ?? null } })
      return tx.emailOutbox.update({ where: { id }, data: { status, sentAt: status === 'SENT' ? at : null } })
    },
    async staleSending(cutoff) {
      return tx.emailOutbox.findMany({ where: { status: 'SENDING', emailDelivery_outbox: { some: { status: 'SENDING', startedAt: { lt: cutoff } } } }, select: { id: true } })
    },
    async markUnknown(id, at) {
      await tx.emailDelivery.updateMany({ where: { outboxId: id, status: 'SENDING' }, data: { status: 'UNKNOWN', completedAt: at, errorMessage: 'Delivery outcome requires reconciliation' } })
      return tx.emailOutbox.update({ where: { id }, data: { status: 'UNKNOWN' } })
    }
  }
}
