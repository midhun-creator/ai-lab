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
} from '@nestjs/common';
import {
  AcademicYearSchema,
  AdminEnrolSchema,
  AssignRoleSchema,
  AuditQuerySchema,
  BatchSchema,
  CoordinatorSchema,
  CourseStaffSchema,
  CreateUserSchema,
  DepartmentSchema,
  ImportSchema,
  InstitutionProfileSchema,
  ProgramSchema,
  PromoteBatchSchema,
  ReassignSchema,
  SECTION_SCHEMAS,
  SemesterSchema,
  SetActiveSchema,
  type SettingsSection,
  SetUserStatusSchema,
  TestIntegrationSchema,
  TransferSchema,
  UpdateUserSchema,
  UserListQuerySchema,
} from '@ailab/contracts';
import type { z } from 'zod';
import { AppError } from '../common/app-error.js';
import {
  AllowInMaintenance,
  CurrentUser,
  ReqMeta,
  type RequestMeta,
} from '../common/decorators.js';
import { ZodPipe } from '../common/zod.pipe.js';
import type { Principal } from '../iam/principal.js';
import {
  AdminCourseSchema,
  AdminCoursesService,
  CourseStatusSchema,
  EnrolmentStatusSchema,
} from './admin-courses.service.js';
import { AdminOversightService } from './admin-oversight.service.js';
import { AdminPeopleService } from './admin-people.service.js';
import { AdminStructureService } from './admin-structure.service.js';
import { AdminSystemService } from './admin-system.service.js';

type Out<T extends z.ZodType> = z.output<T>;
const uuid = new ParseUUIDPipe();
const pipe = <T extends z.ZodType>(s: T) => new ZodPipe(s);

/**
 * The admin console API. Every route checks the caller's admin scope in its service;
 * department admins get the same routes limited to their departments.
 */
@AllowInMaintenance()
@Controller('admin')
export class AdminController {
  constructor(
    private readonly people: AdminPeopleService,
    private readonly structure: AdminStructureService,
    private readonly courses: AdminCoursesService,
    private readonly oversight: AdminOversightService,
    private readonly system: AdminSystemService,
  ) {}

  /* ───────────── home, institution, access, audit ───────────── */

  @Get('overview')
  overview(@CurrentUser() p: Principal) {
    return this.oversight.overview(p);
  }

  @Get('institution')
  institution(@CurrentUser() p: Principal) {
    return this.oversight.institution(p);
  }

  @Put('institution/profile')
  @HttpCode(204)
  saveProfile(
    @CurrentUser() p: Principal,
    @Body(pipe(InstitutionProfileSchema)) b: Out<typeof InstitutionProfileSchema>,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.oversight.saveProfile(p, b, meta);
  }

  @Put('institution/settings/:section')
  saveSection(
    @CurrentUser() p: Principal,
    @Param('section') section: string,
    @Body() body: unknown,
    @ReqMeta() meta: RequestMeta,
  ) {
    if (!(section in SECTION_SCHEMAS)) throw AppError.notFound('Settings section');
    return this.oversight.saveSection(p, section as SettingsSection, body, meta);
  }

  @Get('access')
  access(@CurrentUser() p: Principal) {
    return this.oversight.access(p);
  }

  @Get('audit')
  audit(
    @CurrentUser() p: Principal,
    @Query(pipe(AuditQuerySchema)) q: Out<typeof AuditQuerySchema>,
  ) {
    return this.oversight.auditPage(p, q);
  }

  @Get('audit/export')
  auditExport(
    @CurrentUser() p: Principal,
    @Query(pipe(AuditQuerySchema)) q: Out<typeof AuditQuerySchema>,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.oversight.auditExport(p, q, meta);
  }

  /* ───────────── departments ───────────── */

  @Get('departments')
  departments(@CurrentUser() p: Principal) {
    return this.structure.departments(p);
  }

  @Post('departments')
  createDepartment(
    @CurrentUser() p: Principal,
    @Body(pipe(DepartmentSchema)) b: Out<typeof DepartmentSchema>,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.structure.createDepartment(p, b, meta);
  }

  @Get('departments/:id')
  department(@CurrentUser() p: Principal, @Param('id', uuid) id: string) {
    return this.structure.department(p, id);
  }

  @Put('departments/:id')
  @HttpCode(204)
  updateDepartment(
    @CurrentUser() p: Principal,
    @Param('id', uuid) id: string,
    @Body(pipe(DepartmentSchema)) b: Out<typeof DepartmentSchema>,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.structure.updateDepartment(p, id, b, meta);
  }

  @Put('departments/:id/active')
  @HttpCode(204)
  departmentActive(
    @CurrentUser() p: Principal,
    @Param('id', uuid) id: string,
    @Body(pipe(SetActiveSchema)) b: Out<typeof SetActiveSchema>,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.structure.setDepartmentActive(p, id, b.active, meta);
  }

  @Post('departments/:id/coordinators')
  @HttpCode(204)
  addCoordinator(
    @CurrentUser() p: Principal,
    @Param('id', uuid) id: string,
    @Body(pipe(CoordinatorSchema)) b: Out<typeof CoordinatorSchema>,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.structure.addCoordinator(p, id, b.userId, meta);
  }

  @Delete('departments/:id/coordinators/:userId')
  @HttpCode(204)
  removeCoordinator(
    @CurrentUser() p: Principal,
    @Param('id', uuid) id: string,
    @Param('userId', uuid) userId: string,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.structure.removeCoordinator(p, id, userId, meta);
  }

  /* ───────────── academic structure ───────────── */

  @Get('structure')
  getStructure(@CurrentUser() p: Principal) {
    return this.structure.structure(p);
  }

  @Post('years')
  createYear(
    @CurrentUser() p: Principal,
    @Body(pipe(AcademicYearSchema)) b: Out<typeof AcademicYearSchema>,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.structure.saveYear(p, null, b, meta);
  }

  @Put('years/:id')
  updateYear(
    @CurrentUser() p: Principal,
    @Param('id', uuid) id: string,
    @Body(pipe(AcademicYearSchema)) b: Out<typeof AcademicYearSchema>,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.structure.saveYear(p, id, b, meta);
  }

  @Post('years/:id/archive')
  @HttpCode(200)
  archiveYear(
    @CurrentUser() p: Principal,
    @Param('id', uuid) id: string,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.structure.archivePeriod(p, 'year', id, meta);
  }

  @Post('semesters')
  createSemester(
    @CurrentUser() p: Principal,
    @Body(pipe(SemesterSchema)) b: Out<typeof SemesterSchema>,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.structure.saveSemester(p, null, b, meta);
  }

  @Put('semesters/:id')
  updateSemester(
    @CurrentUser() p: Principal,
    @Param('id', uuid) id: string,
    @Body(pipe(SemesterSchema)) b: Out<typeof SemesterSchema>,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.structure.saveSemester(p, id, b, meta);
  }

  @Post('semesters/:id/archive')
  @HttpCode(200)
  archiveSemester(
    @CurrentUser() p: Principal,
    @Param('id', uuid) id: string,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.structure.archivePeriod(p, 'semester', id, meta);
  }

  @Post('programs')
  createProgram(
    @CurrentUser() p: Principal,
    @Body(pipe(ProgramSchema)) b: Out<typeof ProgramSchema>,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.structure.saveProgram(p, null, b, meta);
  }

  @Put('programs/:id')
  updateProgram(
    @CurrentUser() p: Principal,
    @Param('id', uuid) id: string,
    @Body(pipe(ProgramSchema)) b: Out<typeof ProgramSchema>,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.structure.saveProgram(p, id, b, meta);
  }

  @Put('programs/:id/active')
  @HttpCode(204)
  programActive(
    @CurrentUser() p: Principal,
    @Param('id', uuid) id: string,
    @Body(pipe(SetActiveSchema)) b: Out<typeof SetActiveSchema>,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.structure.setProgramActive(p, id, b.active, meta);
  }

  @Post('batches')
  createBatch(
    @CurrentUser() p: Principal,
    @Body(pipe(BatchSchema)) b: Out<typeof BatchSchema>,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.structure.saveBatch(p, null, b, meta);
  }

  @Put('batches/:id')
  updateBatch(
    @CurrentUser() p: Principal,
    @Param('id', uuid) id: string,
    @Body(pipe(BatchSchema)) b: Out<typeof BatchSchema>,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.structure.saveBatch(p, id, b, meta);
  }

  @Put('batches/:id/active')
  @HttpCode(204)
  batchActive(
    @CurrentUser() p: Principal,
    @Param('id', uuid) id: string,
    @Body(pipe(SetActiveSchema)) b: Out<typeof SetActiveSchema>,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.structure.setBatchActive(p, id, b.active, meta);
  }

  @Post('batches/:id/promote')
  @HttpCode(200)
  promote(
    @CurrentUser() p: Principal,
    @Param('id', uuid) id: string,
    @Body(pipe(PromoteBatchSchema)) b: Out<typeof PromoteBatchSchema>,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.structure.promoteBatch(p, id, b, meta);
  }

  /* ───────────── people ───────────── */

  @Get('users')
  users(
    @CurrentUser() p: Principal,
    @Query(pipe(UserListQuerySchema)) q: Out<typeof UserListQuerySchema>,
  ) {
    return this.people.list(p, q);
  }

  @Get('users/export')
  exportUsers(
    @CurrentUser() p: Principal,
    @Query(pipe(UserListQuerySchema)) q: Out<typeof UserListQuerySchema>,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.people.export(p, q, meta);
  }

  @Post('users')
  createUser(
    @CurrentUser() p: Principal,
    @Body(pipe(CreateUserSchema)) b: Out<typeof CreateUserSchema>,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.people.create(p, b, meta);
  }

  @Post('users/import')
  @HttpCode(200)
  importUsers(
    @CurrentUser() p: Principal,
    @Body(pipe(ImportSchema)) b: Out<typeof ImportSchema>,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.people.import(p, b, meta);
  }

  @Get('users/:id')
  user(@CurrentUser() p: Principal, @Param('id', uuid) id: string) {
    return this.people.detail(p, id);
  }

  @Patch('users/:id')
  @HttpCode(204)
  updateUser(
    @CurrentUser() p: Principal,
    @Param('id', uuid) id: string,
    @Body(pipe(UpdateUserSchema)) b: Out<typeof UpdateUserSchema>,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.people.update(p, id, b, meta);
  }

  @Put('users/:id/status')
  userStatus(
    @CurrentUser() p: Principal,
    @Param('id', uuid) id: string,
    @Body(pipe(SetUserStatusSchema)) b: Out<typeof SetUserStatusSchema>,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.people.setStatus(p, id, b, meta);
  }

  @Post('users/:id/sign-out')
  @HttpCode(200)
  signOut(
    @CurrentUser() p: Principal,
    @Param('id', uuid) id: string,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.people.signOut(p, id, meta);
  }

  @Post('users/:id/password-reset')
  @HttpCode(204)
  passwordReset(
    @CurrentUser() p: Principal,
    @Param('id', uuid) id: string,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.people.requirePasswordReset(p, id, meta);
  }

  @Post('users/:id/roles')
  assignRole(
    @CurrentUser() p: Principal,
    @Param('id', uuid) id: string,
    @Body(pipe(AssignRoleSchema)) b: Out<typeof AssignRoleSchema>,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.people.assignRole(p, id, b, meta);
  }

  @Delete('users/:id/roles/:roleId')
  @HttpCode(204)
  removeRole(
    @CurrentUser() p: Principal,
    @Param('id', uuid) id: string,
    @Param('roleId', uuid) roleId: string,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.people.removeRole(p, id, roleId, meta);
  }

  @Post('users/:id/transfer')
  @HttpCode(204)
  transfer(
    @CurrentUser() p: Principal,
    @Param('id', uuid) id: string,
    @Body(pipe(TransferSchema)) b: Out<typeof TransferSchema>,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.people.transfer(p, id, b, meta);
  }

  /* ───────────── courses and teaching ───────────── */

  @Get('courses')
  courseList(
    @CurrentUser() p: Principal,
    @Query()
    q: {
      semesterId?: string;
      departmentId?: string;
      status?: string;
      q?: string;
      unstaffed?: string;
    },
  ) {
    return this.courses.list(p, {
      semesterId: q.semesterId && /^[0-9a-f-]{36}$/i.test(q.semesterId) ? q.semesterId : undefined,
      departmentId:
        q.departmentId && /^[0-9a-f-]{36}$/i.test(q.departmentId) ? q.departmentId : undefined,
      status: q.status,
      q: q.q?.slice(0, 100),
      unstaffed: q.unstaffed,
    });
  }

  @Post('courses')
  createCourse(
    @CurrentUser() p: Principal,
    @Body(pipe(AdminCourseSchema)) b: Out<typeof AdminCourseSchema>,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.courses.create(p, b, meta);
  }

  @Get('courses/:id')
  course(@CurrentUser() p: Principal, @Param('id', uuid) id: string) {
    return this.courses.detail(p, id);
  }

  @Put('courses/:id/status')
  @HttpCode(204)
  courseStatus(
    @CurrentUser() p: Principal,
    @Param('id', uuid) id: string,
    @Body(pipe(CourseStatusSchema)) b: Out<typeof CourseStatusSchema>,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.courses.setStatus(p, id, b.status, meta);
  }

  @Post('courses/:id/staff')
  @HttpCode(204)
  addStaff(
    @CurrentUser() p: Principal,
    @Param('id', uuid) id: string,
    @Body(pipe(CourseStaffSchema)) b: Out<typeof CourseStaffSchema>,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.courses.addStaff(p, id, b, meta);
  }

  @Delete('courses/:id/staff/:userId')
  @HttpCode(204)
  removeStaff(
    @CurrentUser() p: Principal,
    @Param('id', uuid) id: string,
    @Param('userId', uuid) userId: string,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.courses.removeStaff(p, id, userId, meta);
  }

  @Post('courses/:id/reassign')
  @HttpCode(204)
  reassign(
    @CurrentUser() p: Principal,
    @Param('id', uuid) id: string,
    @Body(pipe(ReassignSchema)) b: Out<typeof ReassignSchema>,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.courses.reassign(p, id, b, meta);
  }

  @Post('courses/:id/enrolments')
  @HttpCode(200)
  enrol(
    @CurrentUser() p: Principal,
    @Param('id', uuid) id: string,
    @Body(pipe(AdminEnrolSchema)) b: Out<typeof AdminEnrolSchema>,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.courses.enrol(p, id, b, meta);
  }

  @Put('courses/:id/enrolments/:userId')
  @HttpCode(204)
  enrolmentStatus(
    @CurrentUser() p: Principal,
    @Param('id', uuid) id: string,
    @Param('userId', uuid) userId: string,
    @Body(pipe(EnrolmentStatusSchema)) b: Out<typeof EnrolmentStatusSchema>,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.courses.setEnrolmentStatus(p, id, userId, b.status, meta);
  }

  @Get('workload')
  workload(@CurrentUser() p: Principal) {
    return this.courses.workload(p);
  }

  /* ───────────── system ───────────── */

  @Get('system/health')
  health(@CurrentUser() p: Principal, @Query('fresh') fresh?: string) {
    return this.system.health(p, fresh === '1');
  }

  @Get('system/storage')
  storage(@CurrentUser() p: Principal) {
    return this.system.storageInfo(p);
  }

  @Get('system/backups')
  backups(@CurrentUser() p: Principal) {
    return this.system.backups(p);
  }

  @Post('system/backups/:name/verify')
  @HttpCode(200)
  verifyBackup(
    @CurrentUser() p: Principal,
    @Param('name') name: string,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.system.verifyBackup(p, name, meta);
  }

  @Get('system/errors')
  errors(@CurrentUser() p: Principal) {
    return this.system.errors(p);
  }

  @Delete('system/errors')
  clearErrors(@CurrentUser() p: Principal, @ReqMeta() meta: RequestMeta) {
    return this.system.clearErrors(p, meta);
  }

  @Get('system/retention')
  retention(@CurrentUser() p: Principal) {
    return this.system.retentionPreview(p);
  }

  @Post('system/retention/run')
  @HttpCode(200)
  cleanup(@CurrentUser() p: Principal, @ReqMeta() meta: RequestMeta) {
    return this.system.cleanup(p, meta);
  }

  @Post('system/integrations/test')
  @HttpCode(200)
  testIntegration(
    @CurrentUser() p: Principal,
    @Body(pipe(TestIntegrationSchema)) b: Out<typeof TestIntegrationSchema>,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.system.testIntegration(p, b.kind, meta);
  }

  @Post('system/email/test')
  @HttpCode(200)
  testEmail(@CurrentUser() p: Principal, @ReqMeta() meta: RequestMeta) {
    return this.system.testEmail(p, meta);
  }

  @Post('system/sign-out-everyone')
  @HttpCode(200)
  signOutEveryone(@CurrentUser() p: Principal, @ReqMeta() meta: RequestMeta) {
    return this.system.signOutEveryone(p, meta);
  }

  @Get('system/recovery')
  recovery(@CurrentUser() p: Principal) {
    return this.system.recovery(p);
  }
}
