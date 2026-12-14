import { Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import nodemailer, { type Transporter } from 'nodemailer';
import { env } from '../config/env.js';

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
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
