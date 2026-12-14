import 'reflect-metadata';
import cookie from '@fastify/cookie';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { Logger } from 'nestjs-pino';
import { randomUUID } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import { AppModule } from './app.module.js';
import { env } from './config/env.js';
import { MAX_PDF_BYTES, MAX_MESSAGE_FILE_BYTES } from '@ailab/contracts';

/** Builds the fully configured app; used by main.ts and by integration tests. */
export async function createApp(): Promise<NestFastifyApplication> {
  const adapter = new FastifyAdapter({
    trustProxy: true,
    bodyLimit: 1024 * 1024, // JSON bodies; PDFs have their own limit below
    genReqId: (req: IncomingMessage) =>
      (req.headers['x-request-id'] as string | undefined) ?? randomUUID(),
  });
  const app = await NestFactory.create<NestFastifyApplication>(AppModule, adapter, {
    bufferLogs: true,
  });
  app.useLogger(app.get(Logger));
  // PDF uploads (POST /v1/files) arrive as the raw file. The parser allows a little over
  // MAX_PDF_BYTES so FilesService can answer an oversized file with a clear message.
  adapter
    .getInstance()
    .addContentTypeParser(
      'application/pdf',
      { parseAs: 'buffer', bodyLimit: MAX_PDF_BYTES + 1024 * 1024 },
      (_req, body, done) => done(null, body),
    );
  // Chat pictures (POST /v1/messages/files) arrive the same way.
  adapter
    .getInstance()
    .addContentTypeParser(
      ['image/png', 'image/jpeg', 'image/webp', 'image/gif'],
      { parseAs: 'buffer', bodyLimit: MAX_MESSAGE_FILE_BYTES + 1024 * 1024 },
      (_req, body, done) => done(null, body),
    );
  app.setGlobalPrefix('v1');
  app.enableShutdownHooks();

  await app.register(helmet, { contentSecurityPolicy: false });
  await app.register(cookie);
  await app.register(rateLimit, {
    global: true,
    max: 300,
    timeWindow: '1 minute',
    keyGenerator: (req) => req.headers.authorization?.slice(-32) ?? req.ip,
  });
  app.enableCors({
    origin: env().WEB_ORIGIN.split(','),
    credentials: true,
    exposedHeaders: ['ETag', 'Location', 'Retry-After'],
  });
  return app;
}
