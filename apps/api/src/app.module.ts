import { Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { LoggerModule } from 'nestjs-pino';
import { randomUUID } from 'node:crypto';
import { AdminModule } from './admin/admin.module.js';
import { AuditModule } from './audit/audit.module.js';
import { AuthModule } from './auth/auth.module.js';
import { ProblemFilter } from './common/problem.filter.js';
import { env } from './config/env.js';
import { HealthController } from './health/health.controller.js';
import { IamModule } from './iam/iam.module.js';
import { ExamsModule } from './exams/exams.module.js';
import { QuizzesModule } from './quizzes/quizzes.module.js';
import { IntegrityModule } from './integrity/integrity.module.js';
import { FilesModule } from './files/files.module.js';
import { LearningModule } from './learning/learning.module.js';
import { MailModule } from './mail/mail.module.js';
import { MessagesModule } from './messages/messages.module.js';
import { StorageModule } from './storage/storage.module.js';
import { TeachingModule } from './teaching/teaching.module.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { SettingsModule } from './settings/settings.service.js';

@Module({
  imports: [
    LoggerModule.forRoot({
      pinoHttp: {
        level:
          env().NODE_ENV === 'test' ? 'silent' : env().NODE_ENV === 'production' ? 'info' : 'debug',
        genReqId: (req) => (req.headers['x-request-id'] as string | undefined) ?? randomUUID(),
        redact: ['req.headers.authorization', 'req.headers.cookie', 'res.headers["set-cookie"]'],
        transport:
          env().NODE_ENV === 'development'
            ? { target: 'pino-pretty', options: { singleLine: true, translateTime: 'HH:MM:ss' } }
            : undefined,
        serializers: {
          req: (req: { id: string; method: string; url: string }) => ({
            id: req.id,
            method: req.method,
            url: req.url,
          }),
          res: (res: { statusCode: number }) => ({ statusCode: res.statusCode }),
        },
        autoLogging: { ignore: (req) => req.url?.startsWith('/v1/health') ?? false },
      },
    }),
    PrismaModule,
    IamModule,
    AuditModule,
    SettingsModule,
    MailModule,
    AuthModule,
    LearningModule,
    StorageModule,
    FilesModule,
    TeachingModule,
    ExamsModule,
    QuizzesModule,
    MessagesModule,
    IntegrityModule,
    AdminModule,
  ],
  controllers: [HealthController],
  providers: [{ provide: APP_FILTER, useClass: ProblemFilter }],
})
export class AppModule {}
