import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  StreamableFile,
} from '@nestjs/common';
import {
  AttendanceExportQuerySchema,
  CreateAnnouncementSchema,
  CreateClassSchema,
  MoveActivitySchema,
  ReorderSchema,
  CreateExperimentSchema,
  CreateModuleSchema,
  CreatePaperSchema,
  CreateResourceSchema,
  CreateSessionSchema,
  RangeQuerySchema,
  SaveAttendanceSchema,
  SetStatusSchema,
  UpdateAnnouncementSchema,
  UpdateClassSchema,
  UpdateExperimentSchema,
  UpdateModuleSchema,
  UpdatePaperSchema,
  UpdateResourceSchema,
  UpdateSessionSchema,
} from '@ailab/contracts';
import type { z } from 'zod';
import { AppError } from '../common/app-error.js';
import { CurrentUser, ReqMeta, type RequestMeta } from '../common/decorators.js';
import { ZodPipe } from '../common/zod.pipe.js';
import type { Principal } from '../iam/principal.js';
import { AttendanceExportService } from './attendance-export.service.js';
import { AttendanceService } from './attendance.service.js';
import { ClassManageService } from './class-manage.service.js';
import { ContentService } from './content.service.js';
import { WorkspaceService } from './workspace.service.js';

const uuid = new ParseUUIDPipe({ version: '7' });
const enrolmentIsAdmin = () =>
  AppError.forbidden('Enrolment is managed by your department. Ask your HOD or coordinator.');
type Out<T extends z.ZodType> = z.output<T>;

function teacher(p: Principal) {
  if (!p.roles.some((r) => r.role === 'TEACHER')) {
    throw AppError.forbidden('This area is for teachers.');
  }
  return p;
}

/** The teacher workspace: overview, classes, content, attendance, people and schedule. */
@Controller('teacher')
export class WorkspaceController {
  constructor(
    private readonly ws: WorkspaceService,
    private readonly content: ContentService,
    private readonly attendance: AttendanceService,
    private readonly manage: ClassManageService,
    private readonly attendanceExport: AttendanceExportService,
  ) {}

  @Get('overview')
  overview(@CurrentUser() p: Principal) {
    return this.ws.overview(teacher(p).userId, p.institutionId);
  }

  @Get('classes')
  classes(@CurrentUser() p: Principal) {
    return this.ws.classes(teacher(p).userId, p.institutionId);
  }

  @Get('classes/:id')
  classOverview(@CurrentUser() p: Principal, @Param('id', uuid) id: string) {
    return this.ws.classOverview(teacher(p).userId, p.institutionId, id);
  }

  @Get('classes/:id/students')
  roster(@CurrentUser() p: Principal, @Param('id', uuid) id: string) {
    return this.ws.roster(teacher(p).userId, p.institutionId, id);
  }

  @Get('students')
  students(@CurrentUser() p: Principal) {
    return this.ws.students(teacher(p).userId, p.institutionId);
  }

  @Get('schedule')
  schedule(
    @CurrentUser() p: Principal,
    @Query(new ZodPipe(RangeQuerySchema)) q: Out<typeof RangeQuerySchema>,
  ) {
    const from = new Date(q.from);
    const to = new Date(q.to);
    if (to <= from || to.getTime() - from.getTime() > 62 * 864e5) {
      throw AppError.validation([
        { path: 'to', code: 'invalid', message: 'Ask for up to two months.' },
      ]);
    }
    return this.ws.schedule(teacher(p).userId, p.institutionId, from, to);
  }

  @Get('gradebook')
  gradebook(@CurrentUser() p: Principal) {
    return this.ws.gradebook(teacher(p).userId, p.institutionId);
  }

  /* ───────────── Content ───────────── */

  @Get('classes/:id/content')
  classContent(@CurrentUser() p: Principal, @Param('id', uuid) id: string) {
    return this.content.content(teacher(p).userId, id);
  }

  @Post('classes/:id/modules')
  @HttpCode(201)
  createModule(
    @CurrentUser() p: Principal,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(CreateModuleSchema)) body: Out<typeof CreateModuleSchema>,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.content.createModule(teacher(p), id, body, meta);
  }

  @Patch('modules/:id')
  updateModule(
    @CurrentUser() p: Principal,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(UpdateModuleSchema)) body: Out<typeof UpdateModuleSchema>,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.content.updateModule(teacher(p), id, body, meta);
  }

  @Patch('activities/:id')
  activityStatus(
    @CurrentUser() p: Principal,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(SetStatusSchema)) body: Out<typeof SetStatusSchema>,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.content.setActivityStatus(teacher(p), id, body.status, meta);
  }

  @Post('classes/:id/resources')
  @HttpCode(201)
  createResource(
    @CurrentUser() p: Principal,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(CreateResourceSchema)) body: Out<typeof CreateResourceSchema>,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.content.createResource(teacher(p), id, body, meta);
  }

  @Get('classes/:id/lab')
  lab(@CurrentUser() p: Principal, @Param('id', uuid) id: string) {
    return this.content.lab(teacher(p).userId, id);
  }

  @Post('classes/:id/experiments')
  @HttpCode(201)
  createExperiment(
    @CurrentUser() p: Principal,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(CreateExperimentSchema)) body: Out<typeof CreateExperimentSchema>,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.content.createExperiment(teacher(p), id, body, meta);
  }

  @Get('classes/:id/announcements')
  announcements(@CurrentUser() p: Principal, @Param('id', uuid) id: string) {
    return this.content.announcements(teacher(p).userId, id);
  }

  @Post('classes/:id/announcements')
  @HttpCode(201)
  announce(
    @CurrentUser() p: Principal,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(CreateAnnouncementSchema)) body: Out<typeof CreateAnnouncementSchema>,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.content.announce(teacher(p), id, body, meta);
  }

  @Get('classes/:id/papers')
  papers(@CurrentUser() p: Principal, @Param('id', uuid) id: string) {
    return this.content.papers(teacher(p).userId, id);
  }

  @Post('classes/:id/papers')
  @HttpCode(201)
  createPaper(
    @CurrentUser() p: Principal,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(CreatePaperSchema)) body: Out<typeof CreatePaperSchema>,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.content.createPaper(teacher(p), id, body, meta);
  }

  @Patch('papers/:id')
  paperStatus(
    @CurrentUser() p: Principal,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(SetStatusSchema)) body: Out<typeof SetStatusSchema>,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.content.setPaperStatus(teacher(p), id, body.status, meta);
  }

  /* ───────────── Attendance ───────────── */

  @Post('classes/:id/sessions')
  @HttpCode(201)
  createSession(
    @CurrentUser() p: Principal,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(CreateSessionSchema)) body: Out<typeof CreateSessionSchema>,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.attendance.createSession(teacher(p), id, body, meta);
  }

  /** What an attendance export would hold: saved sessions, ones left out, students. */
  @Get('classes/:id/attendance/export/summary')
  exportSummary(
    @CurrentUser() p: Principal,
    @Param('id', uuid) id: string,
    @Query(new ZodPipe(AttendanceExportQuerySchema)) q: Out<typeof AttendanceExportQuerySchema>,
  ) {
    return this.attendanceExport.summary(teacher(p).userId, id, q);
  }

  /** Saved attendance for one session or a date range, as an Excel workbook. */
  @Get('classes/:id/attendance/export')
  async exportAttendance(
    @CurrentUser() p: Principal,
    @Param('id', uuid) id: string,
    @Query(new ZodPipe(AttendanceExportQuerySchema)) q: Out<typeof AttendanceExportQuerySchema>,
    @ReqMeta() meta: RequestMeta,
  ) {
    const { file, filename } = await this.attendanceExport.export(teacher(p), id, q, meta);
    return new StreamableFile(file, {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      length: file.length,
      disposition: `attachment; filename="${filename}"`,
    });
  }

  @Get('sessions/:id')
  session(@CurrentUser() p: Principal, @Param('id', uuid) id: string) {
    return this.attendance.session(teacher(p).userId, p.institutionId, id);
  }

  @Put('sessions/:id/attendance')
  saveAttendance(
    @CurrentUser() p: Principal,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(SaveAttendanceSchema)) body: Out<typeof SaveAttendanceSchema>,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.attendance.save(teacher(p), id, body, meta);
  }

  /* ───────────── Setting up a class ───────────── */

  @Get('classes/archived')
  archivedClasses(@CurrentUser() p: Principal) {
    return this.manage.archived(teacher(p).userId);
  }

  @Get('class-options')
  classOptions(@CurrentUser() p: Principal) {
    return this.manage.options(teacher(p));
  }

  @Post('classes')
  @HttpCode(201)
  createClass(
    @CurrentUser() p: Principal,
    @Body(new ZodPipe(CreateClassSchema)) body: Out<typeof CreateClassSchema>,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.manage.create(teacher(p), body, meta);
  }

  @Patch('classes/:id')
  updateClass(
    @CurrentUser() p: Principal,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(UpdateClassSchema)) body: Out<typeof UpdateClassSchema>,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.manage.update(teacher(p), id, body, meta);
  }

  /**
   * Enrolment belongs to the department (HOD) and the Main Admin (admin console), not to
   * teachers. These routes stay so old clients get a clear refusal instead of a 404.
   */
  @Get('classes/:id/candidates')
  candidates() {
    throw enrolmentIsAdmin();
  }

  @Post('classes/:id/enrolments')
  enrol() {
    throw enrolmentIsAdmin();
  }

  @Delete('classes/:id/enrolments/:studentId')
  unenrol() {
    throw enrolmentIsAdmin();
  }

  /* ───────────── Editing content ───────────── */

  @Put('classes/:id/modules/order')
  reorderModules(
    @CurrentUser() p: Principal,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(ReorderSchema)) body: Out<typeof ReorderSchema>,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.content.reorderModules(teacher(p), id, body.ids, meta);
  }

  @Put('modules/:id/order')
  reorderActivities(
    @CurrentUser() p: Principal,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(ReorderSchema)) body: Out<typeof ReorderSchema>,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.content.reorderActivities(teacher(p), id, body.ids, meta);
  }

  @Post('activities/:id/move')
  moveActivity(
    @CurrentUser() p: Principal,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(MoveActivitySchema)) body: Out<typeof MoveActivitySchema>,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.content.moveActivity(teacher(p), id, body.sectionId, meta);
  }

  @Delete('modules/:id')
  deleteModule(
    @CurrentUser() p: Principal,
    @Param('id', uuid) id: string,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.content.deleteModule(teacher(p), id, meta);
  }

  @Delete('activities/:id')
  deleteActivity(
    @CurrentUser() p: Principal,
    @Param('id', uuid) id: string,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.content.deleteActivity(teacher(p), id, meta);
  }

  @Get('resources/:id')
  resource(@CurrentUser() p: Principal, @Param('id', uuid) id: string) {
    return this.content.resource(teacher(p).userId, id);
  }

  @Patch('resources/:id')
  updateResource(
    @CurrentUser() p: Principal,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(UpdateResourceSchema)) body: Out<typeof UpdateResourceSchema>,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.content.updateResource(teacher(p), id, body, meta);
  }

  @Get('experiments/:id')
  experiment(@CurrentUser() p: Principal, @Param('id', uuid) id: string) {
    return this.content.experiment(teacher(p).userId, id);
  }

  @Put('experiments/:id')
  updateExperiment(
    @CurrentUser() p: Principal,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(UpdateExperimentSchema)) body: Out<typeof UpdateExperimentSchema>,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.content.updateExperiment(teacher(p), id, body, meta);
  }

  @Get('papers/:id')
  paper(@CurrentUser() p: Principal, @Param('id', uuid) id: string) {
    return this.content.paper(teacher(p).userId, id);
  }

  @Put('papers/:id')
  updatePaper(
    @CurrentUser() p: Principal,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(UpdatePaperSchema)) body: Out<typeof UpdatePaperSchema>,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.content.updatePaper(teacher(p), id, body, meta);
  }

  @Delete('papers/:id')
  deletePaper(
    @CurrentUser() p: Principal,
    @Param('id', uuid) id: string,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.content.deletePaper(teacher(p), id, meta);
  }

  @Patch('announcements/:id')
  updateAnnouncement(
    @CurrentUser() p: Principal,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(UpdateAnnouncementSchema)) body: Out<typeof UpdateAnnouncementSchema>,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.content.updateAnnouncement(teacher(p), id, body, meta);
  }

  @Delete('announcements/:id')
  deleteAnnouncement(
    @CurrentUser() p: Principal,
    @Param('id', uuid) id: string,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.content.deleteAnnouncement(teacher(p), id, meta);
  }

  @Patch('sessions/:id')
  updateSession(
    @CurrentUser() p: Principal,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(UpdateSessionSchema)) body: Out<typeof UpdateSessionSchema>,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.attendance.updateSession(teacher(p), id, body, meta);
  }

  @Delete('sessions/:id')
  deleteSession(
    @CurrentUser() p: Principal,
    @Param('id', uuid) id: string,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.attendance.deleteSession(teacher(p), id, meta);
  }
}
