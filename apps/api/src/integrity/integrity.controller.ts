import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Put } from '@nestjs/common';
import { IntegrityVerdictSchema, RunIntegritySchema } from '@ailab/contracts';
import type { z } from 'zod';
import { AppError } from '../common/app-error.js';
import { CurrentUser, ReqMeta, type RequestMeta } from '../common/decorators.js';
import { ZodPipe } from '../common/zod.pipe.js';
import type { Principal } from '../iam/principal.js';
import { IntegrityService } from './integrity.service.js';

const uuid = new ParseUUIDPipe({ version: '7' });
const source = new ParseUUIDPipe({ version: '7' });

function teacher(p: Principal) {
  if (!p.roles.some((r) => r.role === 'TEACHER'))
    throw AppError.forbidden('This area is for teachers.');
  return p;
}

const SOURCES = { lab: 'LAB', assignment: 'ASSIGNMENT' } as const;

/** Code similarity checks: course staff only (docs/permissions.md). */
@Controller('teacher/integrity')
export class IntegrityController {
  constructor(private readonly svc: IntegrityService) {}

  @Get()
  overview(@CurrentUser() p: Principal) {
    return this.svc.overview(teacher(p).userId);
  }

  @Get('tasks/:source/:id')
  task(
    @CurrentUser() p: Principal,
    @Param('source') kind: string,
    @Param('id', source) id: string,
  ) {
    const s = SOURCES[kind as keyof typeof SOURCES];
    if (!s) throw AppError.notFound('Task');
    return this.svc.taskDetail(teacher(p).userId, s, id);
  }

  @Post('runs')
  @HttpCode(202)
  start(
    @CurrentUser() p: Principal,
    @Body(new ZodPipe(RunIntegritySchema)) body: z.output<typeof RunIntegritySchema>,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.svc.start(teacher(p), body, meta);
  }

  @Get('runs/:id')
  run(@CurrentUser() p: Principal, @Param('id', uuid) id: string) {
    return this.svc.run(teacher(p).userId, id);
  }

  @Get('pairs/:id')
  pair(@CurrentUser() p: Principal, @Param('id', uuid) id: string) {
    return this.svc.pair(teacher(p).userId, id);
  }

  @Put('pairs/:id/verdict')
  verdict(
    @CurrentUser() p: Principal,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(IntegrityVerdictSchema)) body: z.output<typeof IntegrityVerdictSchema>,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.svc.setVerdict(teacher(p), id, body, meta);
  }
}
