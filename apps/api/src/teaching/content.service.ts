import { Injectable } from '@nestjs/common';
import type {
  ClassContent,
  ClassLabItem,
  ContentStatus,
  CreateAnnouncementSchema,
  CreateExperimentSchema,
  CreateModuleSchema,
  CreatePaperSchema,
  CreateResourceSchema,
  TeacherExperiment,
  TeacherPaper,
  TeacherPaperItem,
  TeacherResource,
  UpdateAnnouncementSchema,
  UpdateExperimentSchema,
  UpdateModuleSchema,
  UpdatePaperSchema,
  UpdateResourceSchema,
} from '@ailab/contracts';
import type { z } from 'zod';
import { AuditService } from '../audit/audit.service.js';
import { AppError } from '../common/app-error.js';
import { ErrorCode } from '@ailab/contracts';
import type { RequestMeta } from '../common/decorators.js';
import type { Principal } from '../iam/principal.js';
import { fileRef } from '../files/files.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { assertCourseTeacher, staffRole } from './class-data.js';
import { SettingsService } from '../settings/settings.service.js';

type In<T extends z.ZodType> = z.output<T>;
type Tx = Parameters<Parameters<PrismaService['$transaction']>[0]>[0];

/**
 * What a teacher puts into a class: modules, readings and links, lab experiments with their
 * test cases, announcements and past question papers. Students see something only once it is
 * PUBLISHED (and its module too), so a draft can be prepared quietly.
 */
@Injectable()
export class ContentService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly settings: SettingsService,
  ) {}

  private log(
    p: Principal,
    meta: RequestMeta,
    action: string,
    entityType: string,
    entityId: string,
    after: object,
    tx?: Tx,
  ) {
    return this.audit.record(
      {
        institutionId: p.institutionId,
        actorId: p.userId,
        action,
        entityType,
        entityId,
        after,
        ip: meta.ip,
        traceId: meta.traceId,
      },
      tx,
    );
  }

  /** Tell the class, if it can see the class: a draft course notifies nobody. */
  private async notifyClass(
    tx: Tx,
    courseId: string,
    n: { type: string; title: string; body: string; link: string },
  ) {
    const students = await tx.courseEnrolment.findMany({
      where: { courseId, status: 'ACTIVE', course: { status: 'PUBLISHED' } },
      select: { userId: true },
    });
    if (students.length) {
      await tx.notification.createMany({ data: students.map((s) => ({ userId: s.userId, ...n })) });
    }
  }

  private async section(courseId: string, sectionId: string) {
    const s = await this.prisma.courseSection.findFirst({ where: { id: sectionId, courseId } });
    if (!s) {
      throw AppError.validation([
        { path: 'sectionId', code: 'invalid', message: 'Choose a module of this course.' },
      ]);
    }
    return s;
  }

  private async nextPosition(tx: Tx, sectionId: string) {
    const last = await tx.activity.aggregate({ where: { sectionId }, _max: { position: true } });
    return (last._max.position ?? 0) + 1;
  }

  /**
   * A PDF the teacher just uploaded for this purpose and hasn't attached anywhere yet. Anything
   * else (someone else's file, one already in use) is refused, so files can't be re-pointed.
   */
  private async claimFile(
    p: Principal,
    fileId: string,
    purpose: 'NOTE' | 'QUESTION_PAPER',
    path: string,
  ) {
    const f = await this.prisma.storedFile.findFirst({
      where: { id: fileId, uploadedById: p.userId, purpose },
      include: { _count: { select: { resources: true, questionPapers: true, assignments: true } } },
    });
    if (!f || f._count.resources + f._count.questionPapers + f._count.assignments > 0) {
      throw AppError.validation([{ path, code: 'invalid', message: 'Upload the PDF again.' }]);
    }
    return f.id;
  }

  /** Students' work in an activity: anything submitted, or code they have started. */
  /** Students who have done anything with it: finished a reading, handed in, written code. */
  private async studentWork(activityId: string) {
    const [done, subs, lab, code] = await Promise.all([
      this.prisma.activityCompletion.count({ where: { activityId } }),
      this.prisma.submission.count({
        where: { assignmentId: activityId, currentVersionNo: { gt: 0 } },
      }),
      this.prisma.labSubmission.count({
        where: { experimentId: activityId, status: { not: 'NOT_STARTED' } },
      }),
      this.prisma.codeWork.count({ where: { experimentId: activityId, code: { not: '' } } }),
    ]);
    return done + subs + lab + code;
  }

  /* ───────────── Modules and their contents ───────────── */

  async content(userId: string, courseId: string): Promise<ClassContent> {
    const role = await staffRole(this.prisma, userId, courseId);
    const [sections, enrolled] = await Promise.all([
      this.prisma.courseSection.findMany({
        where: { courseId },
        orderBy: { position: 'asc' },
        include: {
          activities: {
            orderBy: { position: 'asc' },
            include: {
              resource: { select: { kind: true } },
              assignment: {
                select: {
                  dueAt: true,
                  maxMarks: true,
                  _count: { select: { submissions: { where: { currentVersionNo: { gt: 0 } } } } },
                },
              },
              experiment: {
                select: {
                  number: true,
                  dueAt: true,
                  maxMarks: true,
                  _count: {
                    select: { labSubmissions: { where: { status: { not: 'NOT_STARTED' } } } },
                  },
                },
              },
              _count: { select: { completions: true } },
            },
          },
        },
      }),
      this.prisma.courseEnrolment.count({ where: { courseId, status: 'ACTIVE' } }),
    ]);
    return {
      canEdit: role === 'TEACHER',
      enrolled,
      modules: sections.map((s) => ({
        id: s.id,
        title: s.title,
        summary: s.summary,
        status: s.status,
        position: s.position,
        activities: s.activities.map((a) => ({
          id: a.id,
          kind: a.type,
          title: a.title,
          status: a.status,
          resourceKind: a.resource?.kind,
          dueAt: (a.assignment?.dueAt ?? a.experiment?.dueAt)?.toISOString(),
          maxMarks: a.assignment?.maxMarks ?? a.experiment?.maxMarks,
          experimentNo: a.experiment?.number,
          reached: a.assignment
            ? a.assignment._count.submissions
            : a.experiment
              ? a.experiment._count.labSubmissions
              : a._count.completions,
        })),
      })),
    };
  }

  async createModule(
    p: Principal,
    courseId: string,
    body: In<typeof CreateModuleSchema>,
    meta: RequestMeta,
  ) {
    await assertCourseTeacher(this.prisma, p.userId, courseId);
    return this.prisma.$transaction(async (tx) => {
      const last = await tx.courseSection.aggregate({
        where: { courseId },
        _max: { position: true },
      });
      const s = await tx.courseSection.create({
        data: {
          courseId,
          title: body.title,
          summary: body.summary,
          position: (last._max.position ?? 0) + 1,
          status: body.publish ? 'PUBLISHED' : 'DRAFT',
        },
      });
      await this.log(
        p,
        meta,
        'module.created',
        'course_section',
        s.id,
        { courseId, title: s.title },
        tx,
      );
      return { id: s.id };
    });
  }

  async updateModule(
    p: Principal,
    id: string,
    body: In<typeof UpdateModuleSchema>,
    meta: RequestMeta,
  ) {
    const s = await this.prisma.courseSection.findUnique({
      where: { id },
      include: {
        course: true,
        _count: { select: { activities: { where: { status: 'PUBLISHED' } } } },
      },
    });
    if (!s) throw AppError.notFound('Module');
    await assertCourseTeacher(this.prisma, p.userId, s.courseId);
    await this.prisma.$transaction(async (tx) => {
      await tx.courseSection.update({ where: { id }, data: body });
      // Opening a module with things in it shows them all at once: tell the class.
      if (body.status === 'PUBLISHED' && s.status === 'DRAFT' && s._count.activities > 0) {
        const n = s._count.activities;
        await this.notifyClass(tx, s.courseId, {
          type: 'resource',
          title: `Now open in ${s.course.code}: ${body.title ?? s.title}`,
          body: `${n} new ${n === 1 ? 'item' : 'items'} to work through`,
          link: `/courses/${s.courseId}`,
        });
      }
      await this.log(p, meta, 'module.updated', 'course_section', id, body, tx);
    });
    return { id };
  }

  /** Publish, hide or return an activity (reading, assignment, experiment) to draft. */
  async setActivityStatus(p: Principal, id: string, status: ContentStatus, meta: RequestMeta) {
    const a = await this.prisma.activity.findUnique({
      where: { id },
      include: { course: true, section: true, experiment: true },
    });
    if (!a) throw AppError.notFound('Activity');
    await assertCourseTeacher(this.prisma, p.userId, a.courseId);
    if (a.status === status) return { id, status };
    await this.prisma.$transaction(async (tx) => {
      await tx.activity.update({ where: { id }, data: { status } });
      // A first publication is news, if students can see the module it's in. (Assignments are
      // published, and announced, when they're created.)
      if (status === 'PUBLISHED' && a.status === 'DRAFT' && a.section.status === 'PUBLISHED') {
        if (a.type === 'RESOURCE')
          await this.notifyClass(tx, a.courseId, {
            type: 'resource',
            title: `New in ${a.course.code}: ${a.title}`,
            body: a.course.title,
            link: `/courses/${a.courseId}/resources/${a.id}`,
          });
        if (a.type === 'EXPERIMENT' && a.experiment)
          await this.notifyClass(tx, a.courseId, {
            type: 'assignment',
            title: `New experiment: ${a.title}`,
            body: `${a.course.title} · Experiment ${a.experiment.number} · ${a.experiment.maxMarks} marks`,
            link: `/courses/${a.courseId}/experiments/${a.id}`,
          });
      }
      await this.log(
        p,
        meta,
        'activity.status_changed',
        'activity',
        id,
        { from: a.status, to: status },
        tx,
      );
    });
    return { id, status };
  }

  async createResource(
    p: Principal,
    courseId: string,
    body: In<typeof CreateResourceSchema>,
    meta: RequestMeta,
  ) {
    await assertCourseTeacher(this.prisma, p.userId, courseId);
    const section = await this.section(courseId, body.sectionId);
    const course = await this.prisma.course.findUniqueOrThrow({ where: { id: courseId } });
    const fileId =
      body.kind === 'FILE' ? await this.claimFile(p, body.fileId!, 'NOTE', 'fileId') : null;
    return this.prisma.$transaction(async (tx) => {
      const a = await tx.activity.create({
        data: {
          courseId,
          sectionId: section.id,
          type: 'RESOURCE',
          title: body.title,
          position: await this.nextPosition(tx, section.id),
          status: body.publish ? 'PUBLISHED' : 'DRAFT',
          resource: {
            create: {
              kind: body.kind,
              body: body.kind === 'PAGE' ? body.body : null,
              url: body.kind === 'URL' || body.kind === 'VIDEO' ? body.url : null,
              fileId,
              minutes: body.minutes,
            },
          },
        },
      });
      if (body.publish && section.status === 'PUBLISHED') {
        await this.notifyClass(tx, courseId, {
          type: 'resource',
          title: `New in ${course.code}: ${body.title}`,
          body: `${course.title} · ${section.title}`,
          link: `/courses/${courseId}/resources/${a.id}`,
        });
      }
      await this.log(
        p,
        meta,
        'resource.created',
        'activity',
        a.id,
        { courseId, kind: body.kind },
        tx,
      );
      return { id: a.id };
    });
  }

  /* ───────────── Lab experiments ───────────── */

  async lab(userId: string, courseId: string): Promise<ClassLabItem[]> {
    await staffRole(this.prisma, userId, courseId);
    const [rows, enrolled] = await Promise.all([
      this.prisma.activity.findMany({
        where: { courseId, type: 'EXPERIMENT' },
        include: {
          section: { select: { title: true } },
          experiment: {
            include: {
              testCases: { select: { hidden: true } },
              labSubmissions: { select: { status: true } },
            },
          },
        },
      }),
      this.prisma.courseEnrolment.count({ where: { courseId, status: 'ACTIVE' } }),
    ]);
    return rows
      .filter((a) => a.experiment)
      .map((a) => {
        const e = a.experiment!;
        const subs = e.labSubmissions.filter((l) => l.status !== 'NOT_STARTED');
        return {
          id: a.id,
          number: e.number,
          title: a.title,
          status: a.status,
          module: a.section.title,
          language: e.language,
          dueAt: e.dueAt.toISOString(),
          maxMarks: e.maxMarks,
          tests: e.testCases.length,
          hiddenTests: e.testCases.filter((t) => t.hidden).length,
          submitted: subs.length,
          verified: subs.filter((l) => l.status === 'VERIFIED').length,
          corrections: subs.filter((l) => l.status === 'CORRECTION_REQUESTED').length,
          enrolled,
        };
      })
      .sort((a, b) => a.number - b.number);
  }

  async createExperiment(
    p: Principal,
    courseId: string,
    body: In<typeof CreateExperimentSchema>,
    meta: RequestMeta,
  ) {
    await assertCourseTeacher(this.prisma, p.userId, courseId);
    const section = await this.section(courseId, body.sectionId);
    if (new Date(body.dueAt) <= new Date()) {
      throw AppError.validation([
        { path: 'dueAt', code: 'too_small', message: 'The due date must be in the future.' },
      ]);
    }
    const course = await this.prisma.course.findUniqueOrThrow({ where: { id: courseId } });
    const language =
      body.language ?? (await this.settings.get(p.institutionId)).defaults.experimentLanguage;
    return this.prisma.$transaction(async (tx) => {
      const last = await tx.experiment.aggregate({
        where: { activity: { courseId } },
        _max: { number: true },
      });
      const number = (last._max.number ?? 0) + 1;
      const a = await tx.activity.create({
        data: {
          courseId,
          sectionId: section.id,
          type: 'EXPERIMENT',
          title: body.title,
          position: await this.nextPosition(tx, section.id),
          status: body.publish ? 'PUBLISHED' : 'DRAFT',
          experiment: {
            create: {
              number,
              aim: body.aim,
              theory: body.theory,
              algorithm: body.algorithm,
              expectedOutput: body.expectedOutput,
              language,
              starterCode: body.starterCode,
              dueAt: new Date(body.dueAt),
              maxMarks: body.maxMarks,
              vivaQuestions: body.viva,
              practiceQuiz: body.quiz,
              testCases: {
                create: body.testCases.map((t, i) => ({ ...t, position: i + 1 })),
              },
            },
          },
        },
      });
      if (body.publish && section.status === 'PUBLISHED') {
        await this.notifyClass(tx, courseId, {
          type: 'assignment',
          title: `New experiment: ${body.title}`,
          body: `${course.title} · Experiment ${number} · ${body.maxMarks} marks`,
          link: `/courses/${courseId}/experiments/${a.id}`,
        });
      }
      await this.log(
        p,
        meta,
        'experiment.created',
        'activity',
        a.id,
        { courseId, number, tests: body.testCases.length },
        tx,
      );
      return { id: a.id, number };
    });
  }

  /* ───────────── Announcements ───────────── */

  async announcements(userId: string, courseId: string) {
    const role = await staffRole(this.prisma, userId, courseId);
    const rows = await this.prisma.announcement.findMany({
      where: { courseId },
      orderBy: { publishedAt: 'desc' },
      include: { author: { select: { id: true, fullName: true } } },
    });
    return {
      canPost: role === 'TEACHER',
      items: rows.map((a) => ({
        id: a.id,
        title: a.title,
        body: a.body,
        publishedAt: a.publishedAt.toISOString(),
        editedAt: a.editedAt?.toISOString() ?? null,
        author: a.author,
      })),
    };
  }

  async announce(
    p: Principal,
    courseId: string,
    body: In<typeof CreateAnnouncementSchema>,
    meta: RequestMeta,
  ) {
    await assertCourseTeacher(this.prisma, p.userId, courseId);
    const course = await this.prisma.course.findUniqueOrThrow({ where: { id: courseId } });
    return this.prisma.$transaction(async (tx) => {
      const a = await tx.announcement.create({
        data: { courseId, authorId: p.userId, title: body.title, body: body.body },
      });
      await this.notifyClass(tx, courseId, {
        type: 'announcement',
        title: `${course.code}: ${body.title}`,
        body: body.body.slice(0, 140),
        link: `/courses/${courseId}`,
      });
      await this.log(p, meta, 'announcement.created', 'announcement', a.id, { courseId }, tx);
      return { id: a.id };
    });
  }

  /** Change what an announcement says. It isn't sent again; students see it marked edited. */
  async updateAnnouncement(
    p: Principal,
    id: string,
    body: In<typeof UpdateAnnouncementSchema>,
    meta: RequestMeta,
  ) {
    const a = await this.prisma.announcement.findUnique({ where: { id } });
    if (!a) throw AppError.notFound('Announcement');
    await assertCourseTeacher(this.prisma, p.userId, a.courseId);
    if (a.title === body.title && a.body === body.body) return { id };
    await this.prisma.$transaction(async (tx) => {
      await tx.announcement.update({
        where: { id },
        data: { title: body.title, body: body.body, editedAt: new Date() },
      });
      await this.audit.record(
        {
          institutionId: p.institutionId,
          actorId: p.userId,
          action: 'announcement.updated',
          entityType: 'announcement',
          entityId: id,
          before: { title: a.title, body: a.body },
          after: { title: body.title, body: body.body },
          ip: meta.ip,
          traceId: meta.traceId,
        },
        tx,
      );
    });
    return { id };
  }

  /* ───────────── Question papers ───────────── */

  async papers(
    userId: string,
    courseId: string,
  ): Promise<{ canEdit: boolean; items: TeacherPaperItem[] }> {
    const role = await staffRole(this.prisma, userId, courseId);
    const rows = await this.prisma.questionPaper.findMany({
      where: { courseId },
      orderBy: { heldOn: 'desc' },
    });
    return {
      canEdit: role === 'TEACHER',
      items: rows.map((q) => ({
        id: q.id,
        title: q.title,
        kind: q.kind,
        heldOn: q.heldOn.toISOString().slice(0, 10),
        durationMinutes: q.durationMinutes,
        maxMarks: q.maxMarks,
        hasFile: !!q.fileUrl || !!q.fileId,
        status: q.status,
      })),
    };
  }

  async createPaper(
    p: Principal,
    courseId: string,
    body: In<typeof CreatePaperSchema>,
    meta: RequestMeta,
  ) {
    await assertCourseTeacher(this.prisma, p.userId, courseId);
    const fileId = body.fileId
      ? await this.claimFile(p, body.fileId, 'QUESTION_PAPER', 'fileId')
      : null;
    return this.prisma.$transaction(async (tx) => {
      const q = await tx.questionPaper.create({
        data: {
          courseId,
          title: body.title,
          kind: body.kind,
          heldOn: new Date(`${body.heldOn}T00:00:00Z`),
          durationMinutes: body.durationMinutes,
          maxMarks: body.maxMarks,
          body: body.body,
          fileId,
          status: body.publish ? 'PUBLISHED' : 'DRAFT',
        },
      });
      await this.log(
        p,
        meta,
        'paper.created',
        'question_paper',
        q.id,
        { courseId, kind: body.kind },
        tx,
      );
      return { id: q.id };
    });
  }

  async setPaperStatus(p: Principal, id: string, status: ContentStatus, meta: RequestMeta) {
    const q = await this.prisma.questionPaper.findUnique({ where: { id } });
    if (!q) throw AppError.notFound('Question paper');
    await assertCourseTeacher(this.prisma, p.userId, q.courseId);
    await this.prisma.$transaction(async (tx) => {
      await tx.questionPaper.update({ where: { id }, data: { status } });
      await this.log(
        p,
        meta,
        'paper.status_changed',
        'question_paper',
        id,
        { from: q.status, to: status },
        tx,
      );
    });
    return { id, status };
  }

  /* ───────────── Editing and removing ───────────── */

  private async activityFor(userId: string, id: string, type: 'RESOURCE' | 'EXPERIMENT') {
    const a = await this.prisma.activity.findUnique({ where: { id } });
    if (!a || a.type !== type)
      throw AppError.notFound(type === 'RESOURCE' ? 'Reading' : 'Experiment');
    await staffRole(this.prisma, userId, a.courseId);
    return a;
  }

  async resource(userId: string, id: string): Promise<TeacherResource> {
    const a = await this.activityFor(userId, id, 'RESOURCE');
    const r = await this.prisma.resource.findUniqueOrThrow({
      where: { activityId: id },
      include: { file: true },
    });
    return {
      id,
      sectionId: a.sectionId,
      title: a.title,
      status: a.status,
      kind: r.kind,
      body: r.body,
      url: r.url,
      file: r.file ? fileRef(r.file) : null,
      minutes: r.minutes,
    };
  }

  async updateResource(
    p: Principal,
    id: string,
    body: In<typeof UpdateResourceSchema>,
    meta: RequestMeta,
  ) {
    const a = await this.activityFor(p.userId, id, 'RESOURCE');
    await assertCourseTeacher(this.prisma, p.userId, a.courseId);
    const r = await this.prisma.resource.findUniqueOrThrow({ where: { activityId: id } });
    if (r.kind === 'PAGE' && body.body !== undefined && !body.body) {
      throw AppError.validation([{ path: 'body', code: 'too_small', message: 'Add the text.' }]);
    }
    if ((r.kind === 'URL' || r.kind === 'VIDEO') && body.url !== undefined && !body.url) {
      throw AppError.validation([{ path: 'url', code: 'too_small', message: 'Add the link.' }]);
    }
    const fileId =
      r.kind === 'FILE' && body.fileId
        ? await this.claimFile(p, body.fileId, 'NOTE', 'fileId')
        : undefined;
    await this.prisma.$transaction(async (tx) => {
      if (body.title !== undefined)
        await tx.activity.update({ where: { id }, data: { title: body.title } });
      await tx.resource.update({
        where: { activityId: id },
        data: {
          ...(r.kind === 'PAGE' && body.body !== undefined ? { body: body.body } : {}),
          ...((r.kind === 'URL' || r.kind === 'VIDEO') && body.url !== undefined
            ? { url: body.url }
            : {}),
          ...(fileId ? { fileId } : {}),
          ...(body.minutes !== undefined ? { minutes: body.minutes } : {}),
        },
      });
      await this.log(p, meta, 'resource.updated', 'activity', id, { ...body, fileId }, tx);
    });
    return { id };
  }

  async experiment(userId: string, id: string): Promise<TeacherExperiment> {
    const a = await this.activityFor(userId, id, 'EXPERIMENT');
    const e = await this.prisma.experiment.findUniqueOrThrow({
      where: { activityId: id },
      include: { testCases: { orderBy: { position: 'asc' } } },
    });
    return {
      id,
      sectionId: a.sectionId,
      number: e.number,
      title: a.title,
      status: a.status,
      aim: e.aim,
      theory: e.theory,
      algorithm: e.algorithm,
      expectedOutput: e.expectedOutput,
      language: e.language,
      starterCode: e.starterCode,
      dueAt: e.dueAt.toISOString(),
      maxMarks: e.maxMarks,
      testCases: e.testCases.map((t) => ({
        input: t.input,
        expectedOutput: t.expectedOutput,
        hidden: t.hidden,
      })),
      viva: e.vivaQuestions as TeacherExperiment['viva'],
      quiz: e.practiceQuiz as TeacherExperiment['quiz'],
      submitted: await this.studentWork(id),
    };
  }

  async updateExperiment(
    p: Principal,
    id: string,
    body: In<typeof UpdateExperimentSchema>,
    meta: RequestMeta,
  ) {
    const a = await this.activityFor(p.userId, id, 'EXPERIMENT');
    await assertCourseTeacher(this.prisma, p.userId, a.courseId);
    const section = await this.section(a.courseId, body.sectionId);
    const e = await this.prisma.experiment.findUniqueOrThrow({ where: { activityId: id } });
    const dueAt = new Date(body.dueAt);
    if (dueAt.getTime() !== e.dueAt.getTime() && dueAt <= new Date()) {
      throw AppError.validation([
        { path: 'dueAt', code: 'too_small', message: 'The due date must be in the future.' },
      ]);
    }
    const course = await this.prisma.course.findUniqueOrThrow({ where: { id: a.courseId } });
    await this.prisma.$transaction(async (tx) => {
      const moved = section.id !== a.sectionId;
      await tx.activity.update({
        where: { id },
        data: {
          title: body.title,
          ...(moved
            ? { sectionId: section.id, position: await this.nextPosition(tx, section.id) }
            : {}),
        },
      });
      await tx.testCase.deleteMany({ where: { experimentId: id } });
      await tx.experiment.update({
        where: { activityId: id },
        data: {
          aim: body.aim,
          theory: body.theory,
          algorithm: body.algorithm,
          expectedOutput: body.expectedOutput,
          language: body.language,
          starterCode: body.starterCode,
          dueAt,
          maxMarks: body.maxMarks,
          vivaQuestions: body.viva,
          practiceQuiz: body.quiz,
          testCases: { create: body.testCases.map((t, i) => ({ ...t, position: i + 1 })) },
        },
      });
      // A new deadline is news to everyone who can see the experiment.
      if (dueAt.getTime() !== e.dueAt.getTime() && a.status === 'PUBLISHED') {
        await this.notifyClass(tx, a.courseId, {
          type: 'deadline',
          title: `New due date: ${body.title}`,
          body: `${course.code} · Experiment ${e.number}`,
          link: `/courses/${a.courseId}/experiments/${id}`,
        });
      }
      await this.log(
        p,
        meta,
        'experiment.updated',
        'activity',
        id,
        { dueAt: body.dueAt, maxMarks: body.maxMarks, tests: body.testCases.length },
        tx,
      );
    });
    return { id };
  }

  /** Delete a reading, assignment or experiment nobody has worked on; otherwise hide it. */
  async deleteActivity(p: Principal, id: string, meta: RequestMeta) {
    const a = await this.prisma.activity.findUnique({ where: { id } });
    if (!a) throw AppError.notFound('Activity');
    await assertCourseTeacher(this.prisma, p.userId, a.courseId);
    if ((await this.studentWork(id)) > 0) {
      throw new AppError(
        ErrorCode.INVALID_STATE_TRANSITION,
        'Students have already worked on this. Hide it instead, so their work is kept.',
      );
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.activity.delete({ where: { id } });
      await this.audit.record(
        {
          institutionId: p.institutionId,
          actorId: p.userId,
          action: 'activity.deleted',
          entityType: 'activity',
          entityId: id,
          before: { courseId: a.courseId, type: a.type, title: a.title, status: a.status },
          ip: meta.ip,
          traceId: meta.traceId,
        },
        tx,
      );
    });
    return { id };
  }

  async deleteModule(p: Principal, id: string, meta: RequestMeta) {
    const s = await this.prisma.courseSection.findUnique({
      where: { id },
      include: { _count: { select: { activities: true } } },
    });
    if (!s) throw AppError.notFound('Module');
    await assertCourseTeacher(this.prisma, p.userId, s.courseId);
    if (s._count.activities > 0) {
      throw new AppError(
        ErrorCode.INVALID_STATE_TRANSITION,
        'This module still has things in it. Delete or hide them first.',
      );
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.courseSection.delete({ where: { id } });
      const rest = await tx.courseSection.findMany({
        where: { courseId: s.courseId },
        orderBy: { position: 'asc' },
        select: { id: true },
      });
      await this.renumber(
        tx,
        'courseSection',
        rest.map((x) => x.id),
      );
      await this.audit.record(
        {
          institutionId: p.institutionId,
          actorId: p.userId,
          action: 'module.deleted',
          entityType: 'course_section',
          entityId: id,
          before: { courseId: s.courseId, title: s.title },
          ip: meta.ip,
          traceId: meta.traceId,
        },
        tx,
      );
    });
    return { id };
  }

  async paper(userId: string, id: string): Promise<TeacherPaper> {
    const q = await this.prisma.questionPaper.findUnique({
      where: { id },
      include: { file: true },
    });
    if (!q) throw AppError.notFound('Question paper');
    await staffRole(this.prisma, userId, q.courseId);
    return {
      id: q.id,
      title: q.title,
      kind: q.kind,
      heldOn: q.heldOn.toISOString().slice(0, 10),
      durationMinutes: q.durationMinutes,
      maxMarks: q.maxMarks,
      hasFile: !!q.fileUrl || !!q.fileId,
      status: q.status,
      body: q.body,
      file: q.file ? fileRef(q.file) : null,
    };
  }

  async updatePaper(
    p: Principal,
    id: string,
    body: In<typeof UpdatePaperSchema>,
    meta: RequestMeta,
  ) {
    const q = await this.prisma.questionPaper.findUnique({ where: { id } });
    if (!q) throw AppError.notFound('Question paper');
    await assertCourseTeacher(this.prisma, p.userId, q.courseId);
    // Keeping the current PDF is sending its id back; a new id must be a fresh upload.
    const fileId =
      body.fileId && body.fileId !== q.fileId
        ? await this.claimFile(p, body.fileId, 'QUESTION_PAPER', 'fileId')
        : body.fileId;
    await this.prisma.$transaction(async (tx) => {
      await tx.questionPaper.update({
        where: { id },
        data: {
          title: body.title,
          kind: body.kind,
          heldOn: new Date(`${body.heldOn}T00:00:00Z`),
          durationMinutes: body.durationMinutes,
          maxMarks: body.maxMarks,
          body: body.body,
          fileId,
        },
      });
      await this.log(
        p,
        meta,
        'paper.updated',
        'question_paper',
        id,
        { title: body.title, fileId },
        tx,
      );
    });
    return { id };
  }

  async deletePaper(p: Principal, id: string, meta: RequestMeta) {
    const q = await this.prisma.questionPaper.findUnique({ where: { id } });
    if (!q) throw AppError.notFound('Question paper');
    await assertCourseTeacher(this.prisma, p.userId, q.courseId);
    await this.prisma.$transaction(async (tx) => {
      await tx.questionPaper.delete({ where: { id } });
      await this.audit.record(
        {
          institutionId: p.institutionId,
          actorId: p.userId,
          action: 'paper.deleted',
          entityType: 'question_paper',
          entityId: id,
          before: { courseId: q.courseId, title: q.title, status: q.status },
          ip: meta.ip,
          traceId: meta.traceId,
        },
        tx,
      );
    });
    return { id };
  }

  async deleteAnnouncement(p: Principal, id: string, meta: RequestMeta) {
    const a = await this.prisma.announcement.findUnique({ where: { id } });
    if (!a) throw AppError.notFound('Announcement');
    await assertCourseTeacher(this.prisma, p.userId, a.courseId);
    await this.prisma.$transaction(async (tx) => {
      await tx.announcement.delete({ where: { id } });
      await this.audit.record(
        {
          institutionId: p.institutionId,
          actorId: p.userId,
          action: 'announcement.deleted',
          entityType: 'announcement',
          entityId: id,
          before: { courseId: a.courseId, title: a.title },
          ip: meta.ip,
          traceId: meta.traceId,
        },
        tx,
      );
    });
    return { id };
  }

  /* ───────────── Order ───────────── */

  /**
   * Positions are unique per class (modules) and per module (items), so renumbering goes
   * through negative positions first: no two rows ever hold the same number mid-way.
   */
  private async renumber(tx: Tx, model: 'courseSection' | 'activity', ids: string[]) {
    const update = (id: string, position: number) =>
      model === 'courseSection'
        ? tx.courseSection.update({ where: { id }, data: { position } })
        : tx.activity.update({ where: { id }, data: { position } });
    for (const [i, id] of ids.entries()) await update(id, -(i + 1));
    for (const [i, id] of ids.entries()) await update(id, i + 1);
  }

  private sameSet(given: string[], actual: string[], what: string) {
    const a = new Set(actual);
    if (
      given.length !== actual.length ||
      new Set(given).size !== given.length ||
      !given.every((x) => a.has(x))
    ) {
      throw AppError.validation([
        { path: 'ids', code: 'invalid', message: `Send every ${what} exactly once.` },
      ]);
    }
  }

  async reorderModules(p: Principal, courseId: string, ids: string[], meta: RequestMeta) {
    await assertCourseTeacher(this.prisma, p.userId, courseId);
    const modules = await this.prisma.courseSection.findMany({
      where: { courseId },
      select: { id: true },
    });
    this.sameSet(
      ids,
      modules.map((m) => m.id),
      'module of the course',
    );
    await this.prisma.$transaction(async (tx) => {
      await this.renumber(tx, 'courseSection', ids);
      await this.log(p, meta, 'modules.reordered', 'course', courseId, { ids }, tx);
    });
    return { ids };
  }

  async reorderActivities(p: Principal, sectionId: string, ids: string[], meta: RequestMeta) {
    const s = await this.prisma.courseSection.findUnique({
      where: { id: sectionId },
      include: { activities: { select: { id: true } } },
    });
    if (!s) throw AppError.notFound('Module');
    await assertCourseTeacher(this.prisma, p.userId, s.courseId);
    this.sameSet(
      ids,
      s.activities.map((a) => a.id),
      'item in the module',
    );
    await this.prisma.$transaction(async (tx) => {
      await this.renumber(tx, 'activity', ids);
      await this.log(p, meta, 'module.items_reordered', 'course_section', sectionId, { ids }, tx);
    });
    return { ids };
  }

  /**
   * Move an item to the end of another module. If that brings a published item out of a hidden
   * module into an open one, students can now see it, so they're told.
   */
  async moveActivity(p: Principal, id: string, sectionId: string, meta: RequestMeta) {
    const a = await this.prisma.activity.findUnique({
      where: { id },
      include: { course: true, section: true, experiment: true },
    });
    if (!a) throw AppError.notFound('Activity');
    await assertCourseTeacher(this.prisma, p.userId, a.courseId);
    const target = await this.section(a.courseId, sectionId);
    if (target.id === a.sectionId) return { id, sectionId };
    await this.prisma.$transaction(async (tx) => {
      await tx.activity.update({
        where: { id },
        data: { sectionId: target.id, position: await this.nextPosition(tx, target.id) },
      });
      const left = await tx.activity.findMany({
        where: { sectionId: a.sectionId },
        orderBy: { position: 'asc' },
        select: { id: true },
      });
      await this.renumber(
        tx,
        'activity',
        left.map((x) => x.id),
      );
      if (
        a.status === 'PUBLISHED' &&
        a.section.status !== 'PUBLISHED' &&
        target.status === 'PUBLISHED'
      ) {
        await this.notifyClass(tx, a.courseId, {
          type: a.type === 'RESOURCE' ? 'resource' : 'assignment',
          title: `New in ${a.course.code}: ${a.title}`,
          body: `${a.course.title} · ${target.title}`,
          link:
            a.type === 'RESOURCE'
              ? `/courses/${a.courseId}/resources/${id}`
              : a.type === 'EXPERIMENT'
                ? `/courses/${a.courseId}/experiments/${id}`
                : `/assignments/${id}`,
        });
      }
      await this.log(
        p,
        meta,
        'activity.moved',
        'activity',
        id,
        { from: a.sectionId, to: target.id },
        tx,
      );
    });
    return { id, sectionId: target.id };
  }
}
