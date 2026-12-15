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
import { QuizAnswersSchema, QuizGradesSchema, QuizSchema } from '@ailab/contracts';
import type { z } from 'zod';
import { AppError } from '../common/app-error.js';
import { CurrentUser, ReqMeta, type RequestMeta } from '../common/decorators.js';
import { ZodPipe } from '../common/zod.pipe.js';
import type { Principal } from '../iam/principal.js';
import { QuizzesService } from './quizzes.service.js';

const uuid = new ParseUUIDPipe({ version: '7' });

function teacher(p: Principal) {
  if (!p.roles.some((r) => r.role === 'TEACHER'))
    throw AppError.forbidden('This area is for teachers.');
  return p;
}
function student(p: Principal) {
  if (!p.roles.some((r) => r.role === 'STUDENT'))
    throw AppError.forbidden('This area is for students.');
  return p;
}

type Quiz = z.output<typeof QuizSchema>;
type Answers = z.output<typeof QuizAnswersSchema>;

/** Teachers: build, publish and mark the quizzes of courses they teach (docs/quizzes.md). */
@Controller('teacher')
export class TeacherQuizzesController {
  constructor(private readonly quizzes: QuizzesService) {}

  @Get('courses/:id/quizzes')
  list(@CurrentUser() p: Principal, @Param('id', uuid) id: string) {
    return this.quizzes.list(teacher(p).userId, id);
  }

  @Post('courses/:id/quizzes')
  @HttpCode(201)
  create(
    @CurrentUser() p: Principal,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(QuizSchema)) body: Quiz,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.quizzes.create(teacher(p), id, body, meta);
  }

  @Get('quizzes/:id')
  detail(@CurrentUser() p: Principal, @Param('id', uuid) id: string) {
    return this.quizzes.detail(teacher(p).userId, id);
  }

  @Put('quizzes/:id')
  @HttpCode(204)
  update(
    @CurrentUser() p: Principal,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(QuizSchema)) body: Quiz,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.quizzes.update(teacher(p), id, body, meta);
  }

  @Delete('quizzes/:id')
  @HttpCode(204)
  remove(@CurrentUser() p: Principal, @Param('id', uuid) id: string, @ReqMeta() meta: RequestMeta) {
    return this.quizzes.remove(teacher(p), id, meta);
  }

  @Post('quizzes/:id/publish')
  @HttpCode(204)
  publish(
    @CurrentUser() p: Principal,
    @Param('id', uuid) id: string,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.quizzes.publish(teacher(p), id, meta);
  }

  @Post('quizzes/:id/unpublish')
  @HttpCode(204)
  unpublish(
    @CurrentUser() p: Principal,
    @Param('id', uuid) id: string,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.quizzes.unpublish(teacher(p), id, meta);
  }

  @Post('quizzes/:id/release')
  @HttpCode(204)
  release(
    @CurrentUser() p: Principal,
    @Param('id', uuid) id: string,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.quizzes.release(teacher(p), id, meta);
  }

  @Get('quizzes/:id/attempts')
  attempts(@CurrentUser() p: Principal, @Param('id', uuid) id: string) {
    return this.quizzes.attempts(teacher(p).userId, id);
  }

  @Get('quiz-attempts/:id')
  attempt(@CurrentUser() p: Principal, @Param('id', uuid) id: string) {
    return this.quizzes.attempt(teacher(p).userId, id);
  }

  @Put('quiz-attempts/:id/grades')
  grade(
    @CurrentUser() p: Principal,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(QuizGradesSchema)) body: z.output<typeof QuizGradesSchema>,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.quizzes.grade(teacher(p), id, body.grades, meta);
  }
}

/** Students: their course quizzes, answering one, and the result once released. */
@Controller('student')
export class StudentQuizzesController {
  constructor(private readonly quizzes: QuizzesService) {}

  @Get('quizzes')
  all(@CurrentUser() p: Principal) {
    return this.quizzes.studentList(student(p).userId);
  }

  @Get('courses/:id/quizzes')
  list(@CurrentUser() p: Principal, @Param('id', uuid) id: string) {
    return this.quizzes.studentList(student(p).userId, id);
  }

  @Get('quizzes/:id')
  detail(@CurrentUser() p: Principal, @Param('id', uuid) id: string) {
    return this.quizzes.studentQuiz(student(p).userId, id);
  }

  @Put('quizzes/:id/answers')
  save(
    @CurrentUser() p: Principal,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(QuizAnswersSchema)) body: Answers,
  ) {
    return this.quizzes.save(student(p).userId, id, body.answers);
  }

  @Post('quizzes/:id/submit')
  @HttpCode(200)
  submit(
    @CurrentUser() p: Principal,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(QuizAnswersSchema)) body: Answers,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.quizzes.submit(student(p), id, body.answers, meta);
  }
}
