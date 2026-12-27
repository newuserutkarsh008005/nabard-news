import { isIP } from 'node:net'
import { z } from 'zod'

const databaseUrl = z.string().refine(value => {
  if (!URL.canParse(value)) return false
  const url = new URL(value)
  if (!['postgres:', 'postgresql:'].includes(url.protocol) || url.pathname.length < 2 || !url.hostname) return false
  if (['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) return true
  return Boolean(url.username && url.password && ['verify-full', 'require'].includes(url.searchParams.get('sslmode'))
    && url.searchParams.getAll('sslmode').length === 1 && !url.searchParams.has('uselibpqcompat'))
})

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  DATABASE_URL: databaseUrl.optional(),
  PRIVATE_ACCESS_TOKEN: z.string().min(32).optional(),
  GEMINI_API_KEY: z.string().min(1).optional(),
  GROQ_API_KEY: z.string().min(1).optional(),
  GEMINI_MODEL: z.string().min(1).max(100).default('gemini-3.5-flash-lite'),
  GROQ_MODEL: z.string().min(1).max(100).default('openai/gpt-oss-120b'),
  GMAIL_USER: z.string().email().optional(),
  GMAIL_APP_PASSWORD: z.string().min(8).optional(),
  EMAIL_PROVIDER: z.string().trim().toUpperCase().pipe(z.enum(['GMAIL', 'BREVO'])).default('GMAIL'),
  EMAIL_API_KEY: z.string().min(1).optional(),
  EMAIL_FROM: z.string().email().optional(),
  EMAIL_FROM_NAME: z.string().trim().min(1).max(100).optional(),
  BREVO_SMTP_USER: z.string().min(1).optional(),
  BREVO_SMTP_KEY: z.string().min(1).optional(),
  BREVO_SENDER_EMAIL: z.string().email().optional(),
  BREVO_SENDER_NAME: z.string().trim().min(1).max(100).optional(),
  REPORT_RECIPIENT: z.string().trim().email().optional(),
  APPROVED_FEEDS: z.string().default('{}').transform((value, context) => {
    // Accept the shell-style single-quoted value used in .env templates when
    // it is pasted directly into a GitHub Actions secret. The JSON itself
    // remains strict and an empty value still fails validation.
    const normalized = value.trim()
    const json = normalized.startsWith("'") && normalized.endsWith("'")
      ? normalized.slice(1, -1)
      : normalized
    try { return JSON.parse(json) } catch {
      context.addIssue({ code: 'custom', message: 'invalid JSON' })
      return z.NEVER
    }
  }).pipe(z.record(z.string(), z.string())),
  HOST: z.string().refine(value => value === 'localhost' || isIP(value) > 0).default('127.0.0.1'),
  PORT: z.string().regex(/^\d+$/).transform(Number).pipe(z.int().min(1).max(65535)).default(3000),
  LOG_LEVEL: z.enum(['trace', 'debug', 'info', 'warn', 'error', 'fatal']).optional()
}).superRefine((value, context) => {
  if (value.EMAIL_PROVIDER === 'BREVO') {
    const apiConfigured = Boolean(value.EMAIL_API_KEY && value.EMAIL_FROM)
    const smtpConfigured = Boolean(value.BREVO_SMTP_USER && value.BREVO_SMTP_KEY && value.BREVO_SENDER_EMAIL)
    if (!apiConfigured && !smtpConfigured) {
      const apiPartiallyConfigured = Boolean(value.EMAIL_API_KEY || value.EMAIL_FROM)
      const required = apiPartiallyConfigured ? ['EMAIL_API_KEY', 'EMAIL_FROM'] : ['EMAIL_API_KEY', 'EMAIL_FROM']
      for (const key of required) if (!value[key]) context.addIssue({ code: 'custom', path: [key], message: 'required when EMAIL_PROVIDER is BREVO' })
    }
  }
  if (value.EMAIL_PROVIDER === 'GMAIL' && Boolean(value.GMAIL_USER) !== Boolean(value.GMAIL_APP_PASSWORD)) {
    context.addIssue({ code: 'custom', path: ['GMAIL_APP_PASSWORD'], message: 'Gmail user and app password must be configured together' })
  }
})

export function readEnv(input = process.env) {
  const result = schema.safeParse(input)
  if (!result.success) {
    throw new Error('Invalid configuration fields: ' + result.error.issues.map(i => i.path[0]).join(', '))
  }
  const env = result.data
  if (env.NODE_ENV === 'production' && !env.DATABASE_URL) {
    throw new Error('Invalid configuration fields: DATABASE_URL')
  }
  if (env.NODE_ENV === 'production' && !env.PRIVATE_ACCESS_TOKEN) {
    throw new Error('Invalid configuration fields: PRIVATE_ACCESS_TOKEN')
  }
  const levels = { development: 'debug', test: 'warn', production: 'info' }
  return Object.freeze({ ...env, LOG_LEVEL: env.LOG_LEVEL ?? levels[env.NODE_ENV] })
}
