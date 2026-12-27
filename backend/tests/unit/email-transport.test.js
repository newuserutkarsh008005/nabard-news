import { expect, it } from 'vitest'
import { brevoApiTransport, emailConfiguration } from '../../src/modules/email/transport.js'

it('builds the Brevo SMTP relay configuration from SMTP credentials and uses the verified sender', () => {
  const config = emailConfiguration({
    EMAIL_PROVIDER: 'BREVO', BREVO_SMTP_USER: 'login@smtp-brevo.com', BREVO_SMTP_KEY: 'smtp-key',
    BREVO_SENDER_EMAIL: 'reports@example.com', BREVO_SENDER_NAME: 'BFSI Brief'
  })
  expect(config.sender).toBe('BFSI Brief <reports@example.com>')
  expect(config.transport.options).toMatchObject({ host: 'smtp-relay.brevo.com', port: 587, secure: false, requireTLS: true, auth: { user: 'login@smtp-brevo.com', pass: 'smtp-key' } })
})

it('does not create a mail transport when provider credentials are absent', () => {
  expect(emailConfiguration({ EMAIL_PROVIDER: 'GMAIL' })).toEqual({ transport: undefined, sender: undefined })
})

it('sends report mail and PDF attachments through the Brevo API without exposing credentials', async () => {
  let request
  const transport = brevoApiTransport({ apiKey: 'private-api-key', fetchImpl: async (...args) => {
    request = args
    return { ok: true, json: async () => ({ messageId: '<brevo-message>' }) }
  } })
  await expect(transport.sendMail({
    from: 'BFSI Brief <reports@example.com>', to: 'owner@example.com', subject: 'Daily report', text: 'Attached.',
    attachments: [{ filename: 'report.pdf', content: Buffer.from('pdf-bytes'), contentType: 'application/pdf' }]
  })).resolves.toEqual({ messageId: '<brevo-message>' })
  expect(request[0]).toBe('https://api.brevo.com/v3/smtp/email')
  expect(request[1].headers['api-key']).toBe('private-api-key')
  expect(request[1].redirect).toBe('error')
  expect(JSON.parse(request[1].body)).toMatchObject({
    sender: { name: 'BFSI Brief', email: 'reports@example.com' },
    to: [{ email: 'owner@example.com' }], subject: 'Daily report', textContent: 'Attached.',
    attachment: [{ name: 'report.pdf', content: Buffer.from('pdf-bytes').toString('base64') }]
  })
})
