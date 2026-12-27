import { expect, it } from 'vitest'
import { readEnv } from '../../src/config/env.js'

it.each([['development','debug'], ['test','warn'], ['production','info']])('defaults for %s', (NODE_ENV, level) => {
  expect(readEnv({ NODE_ENV, ...(NODE_ENV === 'production' ? { DATABASE_URL: 'postgresql://localhost/test', PRIVATE_ACCESS_TOKEN: 'test-private-token-0000000000000000' } : {}), SECRET: 'private' })).toEqual({
    NODE_ENV, ...(NODE_ENV === 'production' ? { DATABASE_URL: 'postgresql://localhost/test', PRIVATE_ACCESS_TOKEN: 'test-private-token-0000000000000000' } : {}),
    GEMINI_MODEL: 'gemini-3.5-flash-lite', GROQ_MODEL: 'llama-3.3-70b-versatile', EMAIL_PROVIDER: 'GMAIL', APPROVED_FEEDS: {}, HOST: '127.0.0.1', PORT: 3000, LOG_LEVEL: level
  })
})

it.each([{ PORT: '0' }, { PORT: '65536' }, { PORT: '1.2' }, { NODE_ENV: 'prod' },
  { HOST: 'https://localhost' }, { LOG_LEVEL: 'private' }, { APPROVED_FEEDS: 'not-json' }, { APPROVED_FEEDS: '{"rbi":true}' }])('rejects %o', input => {
  expect(() => readEnv(input)).toThrow(/^Invalid configuration fields: [A-Z_]+$/)
})

it('requires Brevo SMTP credentials and a verified sender when Brevo is selected', () => {
  expect(() => readEnv({ EMAIL_PROVIDER: 'BREVO' })).toThrow('EMAIL_API_KEY')
  expect(readEnv({ EMAIL_PROVIDER: 'BREVO', EMAIL_API_KEY: 'api-key', EMAIL_FROM: 'reports@example.com', EMAIL_FROM_NAME: 'BFSI Brief' })).toMatchObject({ EMAIL_PROVIDER: 'BREVO' })
  expect(readEnv({ EMAIL_PROVIDER: 'BREVO', BREVO_SMTP_USER: 'login@smtp-brevo.com', BREVO_SMTP_KEY: 'smtp-key', BREVO_SENDER_EMAIL: 'reports@example.com' })).toMatchObject({ EMAIL_PROVIDER: 'BREVO' })
})
