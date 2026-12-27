import nodemailer from 'nodemailer'

export function gmailTransport({ user, appPassword }) {
  if (!user || !appPassword) throw new TypeError('Gmail SMTP credentials are required for delivery')
  return nodemailer.createTransport({
    host: 'smtp.gmail.com', port: 465, secure: true,
    auth: { user, pass: appPassword }, tls: { minVersion: 'TLSv1.2' },
    connectionTimeout: 12000, greetingTimeout: 12000, socketTimeout: 20000
  })
}
