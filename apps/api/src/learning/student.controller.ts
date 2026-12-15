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
  Query,
} from '@nestjs/common';
import {
  CalendarQuerySchema,
  type SaveCodeRequest,
  SaveCodeSchema,
  type SaveDraftRequest,
  SaveDraftSchema,
  SubmitAssignmentSchema,
  type TutorAskRequest,
  TutorAskSchema,
} from '@ailab/contracts';
import type { z } from 'zod';
import { AppError } from '../common/app-error.js';
import { CurrentUser } from '../common/decorators.js';
import { ZodPipe } from '../common/zod.pipe.js';
import type { Principal } from '../iam/principal.js';
import { CourseMarksService } from '../marks/course-marks.service.js';
import { StudentSubmissionsService } from './student-submissions.service.js';
import { StudentService } from './student.service.js';
import { TutorService } from './tutor.service.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const uuid = new ParseUUIDPipe({ version: '7' });

/** Everything below is scoped to the caller's own active enrolments. */
function student(p: Principal) {
  if (!p.roles.some((r) => r.role === 'STUDENT')) {
    throw AppError.forbidden('This area is for students.');
  }
  return p.userId;
}

@Controller('student')
export class StudentController {
  constructor(
    private readonly svc: StudentService,
    private readonly tutor: TutorService,
    private readonly marks: CourseMarksService,
    private readonly submissionsSvc: StudentSubmissionsService,
  ) {}

  @Get('today')
  today(@CurrentUser() p: Principal) {
    return this.svc.today(student(p), p.institutionId);
  }

  @Get('courses')
  courses(@CurrentUser() p: Principal) {
    return this.svc.courses(student(p));
  }

  @Get('courses/:id')
  course(@CurrentUser() p: Principal, @Param('id', uuid) id: string) {
    return this.svc.course(student(p), id);
  }

  @Get('courses/:id/marks')
  courseMarks(@CurrentUser() p: Principal, @Param('id', uuid) id: string) {
    return this.marks.forStudent(student(p), id);
  }

  @Get('courses/:id/papers')
  papers(@CurrentUser() p: Principal, @Param('id', uuid) id: string) {
    return this.svc.papers(student(p), id);
  }

  @Get('papers/:id')
  paper(@CurrentUser() p: Principal, @Param('id', uuid) id: string) {
    return this.svc.paper(student(p), id);
  }

  @Get('resources/:id')
  resource(@CurrentUser() p: Principal, @Param('id', uuid) id: string) {
    return this.svc.resource(student(p), id);
  }

  @Post('resources/:id/complete')
  @HttpCode(204)
  complete(@CurrentUser() p: Principal, @Param('id', uuid) id: string) {
    return this.svc.complete(student(p), id);
  }

  @Get('labs')
  labs(@CurrentUser() p: Principal) {
    return this.svc.labs(student(p));
  }

  @Get('experiments/:id')
  experiment(@CurrentUser() p: Principal, @Param('id', uuid) id: string) {
    return this.svc.experiment(student(p), id);
  }

  @Put('experiments/:id/code')
  saveCode(
    @CurrentUser() p: Principal,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(SaveCodeSchema)) body: SaveCodeRequest,
  ) {
    return this.svc.saveCode(student(p), id, body.code);
  }

  @Post('experiments/:id/run')
  @HttpCode(200)
  run(@CurrentUser() p: Principal, @Param('id', uuid) id: string) {
    return this.svc.run(student(p), id);
  }

  @Post('experiments/:id/code/submit')
  @HttpCode(200)
  submitCode(@CurrentUser() p: Principal, @Param('id', uuid) id: string) {
    return this.svc.submitCode(student(p), id);
  }

  /** Assignments and lab code the student has started or handed in, in one list. */
  @Get('submissions')
  submissions(@CurrentUser() p: Principal) {
    return this.submissionsSvc.list(student(p));
  }

  @Get('assignments')
  assignments(@CurrentUser() p: Principal) {
    return this.svc.assignments(student(p));
  }

  @Get('assignments/:id')
  assignment(@CurrentUser() p: Principal, @Param('id', uuid) id: string) {
    return this.svc.assignment(student(p), id);
  }

  @Put('assignments/:id/draft')
  saveDraft(
    @CurrentUser() p: Principal,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(SaveDraftSchema)) body: SaveDraftRequest,
  ) {
    return this.svc.saveDraft(student(p), id, body.body);
  }

  @Post('assignments/:id/submit')
  @HttpCode(200)
  submit(
    @CurrentUser() p: Principal,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(SubmitAssignmentSchema)) body: z.output<typeof SubmitAssignmentSchema>,
  ) {
    return this.svc.submit(student(p), id, body.body, body.fileId);
  }

  /** Take back the latest submission while the teacher hasn't started on it. */
  @Delete('assignments/:id/submission')
  withdraw(@CurrentUser() p: Principal, @Param('id', uuid) id: string) {
    return this.svc.withdraw(student(p), p.institutionId, id);
  }

  @Get('attendance')
  attendance(@CurrentUser() p: Principal) {
    return this.svc.attendance(student(p), p.institutionId);
  }

  @Get('calendar')
  calendar(
    @CurrentUser() p: Principal,
    @Query(new ZodPipe(CalendarQuerySchema)) q: { from: string; to: string },
  ) {
    const from = new Date(q.from);
    const to = new Date(q.to);
    if (to.getTime() - from.getTime() > 100 * 864e5) {
      throw AppError.validation([
        { path: 'to', code: 'too_big', message: 'Ask for at most 100 days.' },
      ]);
    }
    return this.svc.calendar(student(p), from, to);
  }

  @Get('performance')
  performance(@CurrentUser() p: Principal) {
    return this.svc.performance(student(p));
  }

  @Get('tutor/status')
  tutorStatus(@CurrentUser() p: Principal, @Query('experimentId') experimentId?: string) {
    const id = experimentId && UUID.test(experimentId) ? experimentId : undefined;
    return this.tutor.status(student(p), p.institutionId, id);
  }

  @Post('tutor/ask')
  @HttpCode(200)
  tutorAsk(@CurrentUser() p: Principal, @Body(new ZodPipe(TutorAskSchema)) body: TutorAskRequest) {
    return this.tutor.ask(student(p), p.institutionId, body);
  }
}

/** Notifications belong to every user, whatever their role. */
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly svc: StudentService) {}

  @Get()
  list(@CurrentUser() p: Principal) {
    return this.svc.notifications(p.userId);
  }

  @Post('read-all')
  @HttpCode(204)
  readAll(@CurrentUser() p: Principal) {
    return this.svc.readAll(p.userId);
  }

  @Post(':id/read')
  @HttpCode(204)
  read(@CurrentUser() p: Principal, @Param('id', uuid) id: string) {
    return this.svc.markRead(p.userId, id);
  }
}
