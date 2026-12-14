import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
} from '@nestjs/common';
import {
  CreateAssignmentSchema,
  GradeSubmissionSchema,
  LabCorrectionSchema,
  LabVerifySchema,
  ReleaseGradesSchema,
  ReturnSubmissionSchema,
  SaveMarksSchema,
  UpdateAssignmentSchema,
  type SaveMarksRequest,
} from '@ailab/contracts';
import type { z } from 'zod';
import { AppError } from '../common/app-error.js';
import { CurrentUser, ReqMeta, type RequestMeta } from '../common/decorators.js';
import { ZodPipe } from '../common/zod.pipe.js';
import type { Principal } from '../iam/principal.js';
import { CourseMarksService } from '../marks/course-marks.service.js';
import { ReviewService } from './review.service.js';
import { TeacherAssignmentsService } from './teacher-assignments.service.js';

const uuid = new ParseUUIDPipe({ version: '7' });

/** Everything below is scoped to courses the caller teaches (course_staff). */
function teacher(p: Principal) {
  if (!p.roles.some((r) => r.role === 'TEACHER')) {
    throw AppError.forbidden('This area is for teachers.');
  }
  return p;
}

@Controller('teacher')
export class TeacherController {
  constructor(
    private readonly assignments: TeacherAssignmentsService,
    private readonly marks: CourseMarksService,
    private readonly review: ReviewService,
  ) {}

  @Get('courses')
  courses(@CurrentUser() p: Principal) {
    return this.marks.teacherCourses(teacher(p).userId);
  }

  @Get('courses/:id/marks')
  courseMarks(@CurrentUser() p: Principal, @Param('id', uuid) id: string) {
    return this.marks.forTeacher(teacher(p).userId, id);
  }

  @Put('courses/:id/marks')
  saveMarks(
    @CurrentUser() p: Principal,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(SaveMarksSchema)) body: SaveMarksRequest,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.marks.save(teacher(p), id, body, meta);
  }

  @Get('assignments')
  list(@CurrentUser() p: Principal) {
    return this.assignments.overview(teacher(p).userId);
  }

  @Post('assignments')
  @HttpCode(201)
  create(
    @CurrentUser() p: Principal,
    @Body(new ZodPipe(CreateAssignmentSchema)) body: z.output<typeof CreateAssignmentSchema>,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.assignments.create(teacher(p), body, meta);
  }

  @Patch('assignments/:id')
  updateAssignment(
    @CurrentUser() p: Principal,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(UpdateAssignmentSchema)) body: z.output<typeof UpdateAssignmentSchema>,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.assignments.update(teacher(p), id, body, meta);
  }

  /* ───────────── Review ───────────── */

  @Get('review')
  reviewQueue(@CurrentUser() p: Principal) {
    return this.review.queue(teacher(p).userId);
  }

  @Get('review/submissions/:id')
  submission(@CurrentUser() p: Principal, @Param('id', uuid) id: string) {
    return this.review.submission(teacher(p).userId, id);
  }

  @Post('review/submissions/:id/grade')
  @HttpCode(200)
  grade(
    @CurrentUser() p: Principal,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(GradeSubmissionSchema)) body: z.output<typeof GradeSubmissionSchema>,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.review.grade(teacher(p), id, body, meta);
  }

  @Post('review/submissions/:id/return')
  @HttpCode(200)
  returnSubmission(
    @CurrentUser() p: Principal,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(ReturnSubmissionSchema)) body: z.output<typeof ReturnSubmissionSchema>,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.review.returnToStudent(teacher(p), id, body, meta);
  }

  @Post('review/release')
  @HttpCode(200)
  release(
    @CurrentUser() p: Principal,
    @Body(new ZodPipe(ReleaseGradesSchema)) body: z.output<typeof ReleaseGradesSchema>,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.review.release(teacher(p), body.submissionIds, meta);
  }

  @Get('review/lab/:id')
  lab(@CurrentUser() p: Principal, @Param('id', uuid) id: string) {
    return this.review.lab(teacher(p).userId, id);
  }

  @Post('review/lab/:id/correction')
  @HttpCode(200)
  correction(
    @CurrentUser() p: Principal,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(LabCorrectionSchema)) body: z.output<typeof LabCorrectionSchema>,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.review.requestCorrection(teacher(p), id, body, meta);
  }

  @Post('review/lab/:id/verify')
  @HttpCode(200)
  verify(
    @CurrentUser() p: Principal,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(LabVerifySchema)) body: z.output<typeof LabVerifySchema>,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.review.verify(teacher(p), id, body, meta);
  }
}
