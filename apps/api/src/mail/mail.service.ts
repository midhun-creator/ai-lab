import { Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import nodemailer, { type Transporter } from 'nodemailer';
import { env } from '../config/env.js';

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
  /** Defaults to MAIL_FROM. Use MailService.sender() for the institution's name. */
  from?: string;
  replyTo?: string;
}

/**
 * Outgoing e-mail over SMTP (Mailpit in development, the college's relay in production).
 * Message bodies may hold one-time codes, so they are never logged.
 */
@Injectable()
export class MailService implements OnModuleDestroy {
  private readonly logger = new Logger(MailService.name);
  private transporter: Transporter | undefined;

  private get transport() {
    this.transporter ??= nodemailer.createTransport(env().SMTP_URL);
    return this.transporter;
  }

  /** MAIL_FROM's address with another display name, e.g. `"GPC AI LAB" <no-reply@…>`. */
  static sender(fromName: string, replyTo = ''): Pick<MailMessage, 'from' | 'replyTo'> {
    const raw = env().MAIL_FROM;
    const address = /<([^>]+)>/.exec(raw)?.[1] ?? raw.trim();
    const name = fromName.replace(/["\\<>\r\n]/g, '').trim();
    return { from: name ? `"${name}" <${address}>` : raw, ...(replyTo ? { replyTo } : {}) };
  }

  /** Checks that the SMTP server answers (admin → System). Throws on failure. */
  async verify(timeoutMs = 4000): Promise<void> {
    await Promise.race([
      this.transport.verify(),
      new Promise((_, rej) => setTimeout(() => rej(new Error('timed out')), timeoutMs)),
    ]);
  }

  async send(message: MailMessage): Promise<void> {
    await this.transport.sendMail({ from: env().MAIL_FROM, ...message });
  }

  /** Sends without making the caller wait; failures are logged without the message content. */
  sendInBackground(message: MailMessage, purpose: string) {
    this.send(message).catch((e: unknown) => {
      this.logger.error(
        `Could not send ${purpose} e-mail: ${(e as Error)?.message ?? 'unknown error'}`,
      );
    });
  }

  onModuleDestroy() {
    this.transporter?.close();
  }
}
