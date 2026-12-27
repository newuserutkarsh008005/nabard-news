import { gmailTransport } from './gmail.transport.js'
import nodemailer from 'nodemailer'

export function brevoTransport({ username, smtpKey }) {
  if (!username || !smtpKey) throw new TypeError('Brevo SMTP credentials are required for delivery')
  return nodemailer.createTransport({
    host: 'smtp-relay.brevo.com', port: 587, secure: false, requireTLS: true,
    auth: { user: username, pass: smtpKey }, tls: { minVersion: 'TLSv1.2' },
    connectionTimeout: 12000, greetingTimeout: 12000, socketTimeout: 20000
  })
}

export function brevoApiTransport({ apiKey, fetchImpl = fetch, timeoutMs = 12000 }) {
  if (!apiKey) throw new TypeError('Brevo API key is required for delivery')
  return {
    async sendMail(message) {
      const match = String(message.from ?? '').match(/^\s*(.*?)\s*<([^<>]+)>\s*$/u)
      const sender = match ? { name: match[1].replace(/^"|"$/gu, ''), email: match[2].trim() } : { email: String(message.from ?? '').trim() }
      const payload = {
        sender, to: [{ email: String(message.to).trim() }], subject: message.subject,
        textContent: message.text ?? '',
        ...(message.attachments?.length ? { attachment: message.attachments.map(item => ({
          name: item.filename, content: Buffer.from(item.content).toString('base64')
        })) } : {})
      }
      const response = await fetchImpl('https://api.brevo.com/v3/smtp/email', {
        method: 'POST', headers: { accept: 'application/json', 'content-type': 'application/json', 'api-key': apiKey },
        body: JSON.stringify(payload), signal: AbortSignal.timeout(timeoutMs), redirect: 'error'
      })
      if (!response.ok) {
        const error = new Error('Brevo email API request failed')
        if (response.status >= 400 && response.status < 600) error.responseCode = response.status
        throw error
      }
      const result = await response.json()
      return { messageId: result.messageId ?? null }
    }
  }
}

export function emailConfiguration(config) {
  if (config.EMAIL_PROVIDER === 'BREVO') {
    if (config.EMAIL_API_KEY && config.EMAIL_FROM) {
      const sender = config.EMAIL_FROM_NAME ? `${config.EMAIL_FROM_NAME} <${config.EMAIL_FROM}>` : config.EMAIL_FROM
      return { transport: brevoApiTransport({ apiKey: config.EMAIL_API_KEY }), sender }
    }
    return {
      transport: brevoTransport({ username: config.BREVO_SMTP_USER, smtpKey: config.BREVO_SMTP_KEY }),
      sender: config.BREVO_SENDER_NAME ? `${config.BREVO_SENDER_NAME} <${config.BREVO_SENDER_EMAIL}>` : config.BREVO_SENDER_EMAIL
    }
  }
  if (config.GMAIL_USER && config.GMAIL_APP_PASSWORD) {
    return { transport: gmailTransport({ user: config.GMAIL_USER, appPassword: config.GMAIL_APP_PASSWORD }), sender: config.GMAIL_USER }
  }
  return { transport: undefined, sender: undefined }
}
