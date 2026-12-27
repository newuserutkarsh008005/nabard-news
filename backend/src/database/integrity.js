import { z } from 'zod'
// Compatibility for Phase 2 callers. New consumers use createServices.
import { createServices } from '../services.js'

export const approveFact = (client, input) => createServices(client).facts.approve(input)
export const publishRevision = (client, revisionId, input) => createServices(client).reports.publish(revisionId, input)
export const incrementUsage = (client, input) => createServices(client).usage.increment(input)

export const financialValue = z.string().regex(/^-?\d{1,16}(\.\d{1,8})?$/)
