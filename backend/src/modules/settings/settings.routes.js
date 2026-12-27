import { z } from 'zod'
import { successResponse } from '../../common/schemas/response.js'
import { parseInput } from '../../common/errors/domain-error.js'

const body = z.strictObject({ dailyDeliveryEnabled: z.boolean().optional(), weeklyDeliveryEnabled: z.boolean().optional() }).refine(value => Object.keys(value).length > 0)
const response = successResponse(z.strictObject({ dailyDeliveryEnabled: z.boolean(), weeklyDeliveryEnabled: z.boolean() }))
const rankingResponse = successResponse(z.strictObject({ relevanceWeights: z.record(z.string(), z.number()), relevanceThreshold: z.number() }))
const rankingBody = z.strictObject({ relevanceWeights: z.strictObject({ bfsirelevance: z.number().min(0).max(100), policyImportance: z.number().min(0).max(100), financialImpact: z.number().min(0).max(100), nationalImportance: z.number().min(0).max(100), recency: z.number().min(0).max(100) }), relevanceThreshold: z.number().min(0).max(100) }).refine(value => Math.abs(Object.values(value.relevanceWeights).reduce((sum, item) => sum + item, 0) - 100) < 1e-9)

export async function settingsRoutes(app, { preHandler }) {
  app.get('/api/v1/settings/delivery', { preHandler }, async request => response(request, await app.services.settings.getDelivery()))
  app.put('/api/v1/settings/delivery', { preHandler }, async request => {
    const input = parseInput(body, request.body)
    return response(request, await app.services.settings.setDelivery(input))
  })
  app.get('/api/v1/settings/ranking', { preHandler }, async request => rankingResponse(request, await app.services.settings.getRanking()))
  app.put('/api/v1/settings/ranking', { preHandler }, async request => rankingResponse(request, await app.services.settings.setRanking(parseInput(rankingBody, request.body))))
}
