import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
} from '@nestjs/common';
import {
  ExamDraftSchema,
  ExamEventReportSchema,
  ExamSessionSchema,
  ExamStartSchema,
  ExtendAttemptSchema,
  GradeExamAttemptSchema,
  SaveExamAnswerSchema,
  type SaveExamAnswerRequest,
} from '@ailab/contracts';
import type { z } from 'zod';
import { AppError } from '../common/app-error.js';
import { CurrentUser, ReqMeta, type RequestMeta } from '../common/decorators.js';
import { ZodPipe } from '../common/zod.pipe.js';
import type { Principal } from '../iam/principal.js';
import { ExamAuthoringService } from './exam-authoring.service.js';
import { ExamResultsService } from './exam-results.service.js';
import { ExamTakingService } from './exam-taking.service.js';

const uuid = new ParseUUIDPipe({ version: '7' });

function teacher(p: Principal) {
  if (!p.roles.some((r) => r.role === 'TEACHER'))
    throw AppError.forbidden('This area is for teachers.');
  return p;
}
function student(p: Principal) {
  if (!p.roles.some((r) => r.role === 'STUDENT'))
    throw AppError.forbidden('This area is for students.');
  return p.userId;
}

type Draft = z.output<typeof ExamDraftSchema>;

/** Teachers: build, publish, watch and mark exams of courses they teach. */
@Controller('teacher')
export class TeacherExamsController {
  constructor(
    private readonly authoring: ExamAuthoringService,
    private readonly results: ExamResultsService,
  ) {}

  @Get('courses/:id/exams')
  list(@CurrentUser() p: Principal, @Param('id', uuid) id: string) {
    return this.authoring.list(teacher(p).userId, id);
  }

  @Post('courses/:id/exams')
  @HttpCode(201)
  create(
    @CurrentUser() p: Principal,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(ExamDraftSchema)) body: Draft,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.authoring.create(teacher(p), id, body, meta);
  }

  @Get('exams/:id')
  get(@CurrentUser() p: Principal, @Param('id', uuid) id: string) {
    return this.authoring.get(teacher(p).userId, id);
  }

  @Put('exams/:id')
  update(
    @CurrentUser() p: Principal,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(ExamDraftSchema)) body: Draft,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.authoring.update(teacher(p), id, body, meta);
  }

  @Delete('exams/:id')
  @HttpCode(204)
  async remove(
    @CurrentUser() p: Principal,
    @Param('id', uuid) id: string,
    @ReqMeta() meta: RequestMeta,
  ) {
    await this.authoring.remove(teacher(p), id, meta);
  }

  @Post('exams/:id/publish')
  @HttpCode(200)
  publish(
    @CurrentUser() p: Principal,
    @Param('id', uuid) id: string,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.authoring.publish(teacher(p), id, meta);
  }

  @Post('exams/:id/unpublish')
  @HttpCode(200)
  unpublish(
    @CurrentUser() p: Principal,
    @Param('id', uuid) id: string,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.authoring.unpublish(teacher(p), id, meta);
  }

  @Get('exams/:id/attempts')
  monitor(@CurrentUser() p: Principal, @Param('id', uuid) id: string) {
    return this.results.monitor(teacher(p).userId, id);
  }

  @Post('exams/:id/release')
  @HttpCode(200)
  release(
    @CurrentUser() p: Principal,
    @Param('id', uuid) id: string,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.results.release(teacher(p), id, meta);
  }

  @Get('exam-attempts/:id')
  review(@CurrentUser() p: Principal, @Param('id', uuid) id: string) {
    return this.results.review(teacher(p).userId, id);
  }

  @Put('exam-attempts/:id/grades')
  grade(
    @CurrentUser() p: Principal,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(GradeExamAttemptSchema)) body: z.output<typeof GradeExamAttemptSchema>,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.results.grade(teacher(p), id, body, meta);
  }

  @Post('exam-attempts/:id/extend')
  @HttpCode(200)
  extend(
    @CurrentUser() p: Principal,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(ExtendAttemptSchema)) body: z.output<typeof ExtendAttemptSchema>,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.results.extend(teacher(p), id, body, meta);
  }
}

/** Students: their exams, taking one, and the result once released. */
@Controller('student')
export class StudentExamsController {
  constructor(private readonly taking: ExamTakingService) {}

  @Get('exams')
  all(@CurrentUser() p: Principal) {
    return this.taking.list(student(p));
  }

  @Get('courses/:id/exams')
  list(@CurrentUser() p: Principal, @Param('id', uuid) id: string) {
    return this.taking.list(student(p), id);
  }

  @Get('exams/:id')
  lobby(@CurrentUser() p: Principal, @Param('id', uuid) id: string) {
    return this.taking.lobby(student(p), id);
  }

  @Post('exams/:id/start')
  @HttpCode(200)
  start(
    @CurrentUser() p: Principal,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(ExamStartSchema)) body: z.output<typeof ExamStartSchema>,
  ) {
    return this.taking.start(student(p), id, body.resumeKey);
  }

  @Get('exams/:id/result')
  result(@CurrentUser() p: Principal, @Param('id', uuid) id: string) {
    return this.taking.result(student(p), id);
  }

  @Put('exam-attempts/:id/answers/:questionId')
  save(
    @CurrentUser() p: Principal,
    @Param('id', uuid) id: string,
    @Param('questionId', uuid) questionId: string,
    @Body(new ZodPipe(SaveExamAnswerSchema)) body: SaveExamAnswerRequest,
  ) {
    return this.taking.save(student(p), id, questionId, body);
  }

  @Post('exam-attempts/:id/events')
  @HttpCode(200)
  report(
    @CurrentUser() p: Principal,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(ExamEventReportSchema)) body: z.output<typeof ExamEventReportSchema>,
  ) {
    return this.taking.report(student(p), id, body);
  }

  @Post('exam-attempts/:id/submit')
  @HttpCode(200)
  submit(
    @CurrentUser() p: Principal,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(ExamSessionSchema)) body: z.output<typeof ExamSessionSchema>,
  ) {
    return this.taking.submit(student(p), id, body.sessionKey);
  }
}
