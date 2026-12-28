import nodemailer from 'nodemailer'
import type { ApiConfig } from './config.ts'

export type MailMessage = {
  to: string
  subject: string
  text: string
}

export type Mailer = {
  send(message: MailMessage): Promise<boolean>
}

/**
 * Build the optional SMTP mailer from config. Returns null when SMTP is not
 * configured (password-reset and invite endpoints then report mail_unavailable
 * / return links for the admin to copy instead).
 */
export function createMailer(config: ApiConfig): Mailer | null {
  const smtp = config.smtp
  if (!smtp) return null
  const transport = nodemailer.createTransport({
    host: smtp.host,
    port: smtp.port,
    secure: smtp.secure,
    ...(smtp.user ? { auth: { user: smtp.user, pass: smtp.password } } : {}),
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
  })
  return {
    async send(message) {
      try {
        await transport.sendMail({
          from: smtp.from,
          to: message.to,
          subject: message.subject,
          text: message.text,
        })
        return true
      } catch {
        return false
      }
    },
  }
}

export function passwordResetUrl(publicUrl: string, token: string): string {
  return `${publicUrl.replace(/\/+$/, '')}/reset?token=${encodeURIComponent(token)}`
}

export function passwordResetEmail(publicUrl: string, token: string): MailMessage {
  const link = passwordResetUrl(publicUrl, token)
  return {
    to: '',
    subject: 'Reset your DriveX password',
    text: [
      'Someone asked to reset the password for your DriveX account.',
      '',
      `Open this link within 30 minutes to choose a new password: ${link}`,
      '',
      'If you did not ask for this, you can ignore this email — your password stays unchanged.',
    ].join('\n'),
  }
}

export function inviteEmail(publicUrl: string, token: string, inviterName?: string): MailMessage {
  const link = passwordResetUrl(publicUrl, token)
  const who = inviterName ? `${inviterName} invited you` : 'You have been invited'
  return {
    to: '',
    subject: 'You are invited to a DriveX server',
    text: [
      `${who} to a self-hosted DriveX file drive.`,
      '',
      `Open this link within 30 minutes to set your password and sign in: ${link}`,
      '',
      'If you were not expecting this invitation, you can ignore this email.',
    ].join('\n'),
  }
}

export function notificationEmail(input: {
  title: string
  body: string
  publicUrl: string
}): Omit<MailMessage, 'to'> {
  return {
    subject: input.title,
    text: [
      input.body,
      '',
      `Open DriveX: ${input.publicUrl.replace(/\/+$/, '')}`,
    ].join('\n'),
  }
}
