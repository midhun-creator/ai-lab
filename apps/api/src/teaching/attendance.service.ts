import { Injectable } from '@nestjs/common';
import {
  ErrorCode,
  type CreateSessionSchema,
  type SaveAttendanceSchema,
  type UpdateSessionSchema,
  type SessionDetail,
} from '@ailab/contracts';
import type { z } from 'zod';
import { AuditService } from '../audit/audit.service.js';
import { AppError } from '../common/app-error.js';
import type { RequestMeta } from '../common/decorators.js';
import type { Principal } from '../iam/principal.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { assertCourseTeacher, ClassData, loadClasses, staffRole, threshold } from './class-data.js';

type CreateSession = z.output<typeof CreateSessionSchema>;
type SaveAttendance = z.output<typeof SaveAttendanceSchema>;

/** Attendance can be taken from shortly before a session starts. */
const EARLY_MS = 15 * 60e3;

/**
 * Sessions and attendance. Everyone starts as present; the teacher (or an assistant) marks
 * who was absent or late. Saving again is a correction: the marks change and the audit log
 * keeps what they were. A student who drops below the threshold in that class is told.
 */
@Injectable()
export class AttendanceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  private async loadSession(userId: string, id: string) {
    const s = await this.prisma.classSession.findUnique({ where: { id } });
    if (!s) throw AppError.notFound('Session');
    await staffRole(this.prisma, userId, s.courseId);
    return s;
  }

  /** One session, or the same slot each week for `repeatWeeks` weeks (a timetable). */
  async createSession(p: Principal, courseId: string, body: CreateSession, meta: RequestMeta) {
    await assertCourseTeacher(this.prisma, p.userId, courseId);
    const start = new Date(body.startsAt).getTime();
    const length = new Date(body.endsAt).getTime() - start;
    const WEEK = 7 * 864e5;
    return this.prisma.$transaction(async (tx) => {
      const ids: string[] = [];
      for (let w = 0; w < body.repeatWeeks; w++) {
        const s = await tx.classSession.create({
          data: {
            courseId,
            kind: body.kind,
            title: body.title,
            room: body.room,
            startsAt: new Date(start + w * WEEK),
            endsAt: new Date(start + w * WEEK + length),
          },
        });
        ids.push(s.id);
      }
      await this.audit.record(
        {
          institutionId: p.institutionId,
          actorId: p.userId,
          action: 'session.created',
          entityType: 'class_session',
          entityId: ids[0]!,
          after: {
            courseId,
            kind: body.kind,
            startsAt: body.startsAt,
            weeks: body.repeatWeeks,
            ids,
          },
          ip: meta.ip,
          traceId: meta.traceId,
        },
        tx,
      );
      return { id: ids[0]!, ids };
    });
  }

  /**
   * Reschedule a session or change its kind, title or room. Moving an upcoming session in a
   * class students can see tells them.
   */
  async updateSession(
    p: Principal,
    id: string,
    body: z.output<typeof UpdateSessionSchema>,
    meta: RequestMeta,
  ) {
    const s = await this.loadSession(p.userId, id);
    await assertCourseTeacher(this.prisma, p.userId, s.courseId);
    const startsAt = new Date(body.startsAt);
    const endsAt = new Date(body.endsAt);
    const moved = startsAt.getTime() !== s.startsAt.getTime() || body.room !== s.room;
    await this.prisma.$transaction(async (tx) => {
      await tx.classSession.update({
        where: { id },
        data: { kind: body.kind, title: body.title, room: body.room, startsAt, endsAt },
      });
      if (moved && !s.takenAt && startsAt > new Date()) {
        const students = await tx.courseEnrolment.findMany({
          where: { courseId: s.courseId, status: 'ACTIVE', course: { status: 'PUBLISHED' } },
          select: { userId: true, course: { select: { code: true, title: true } } },
        });
        if (students.length) {
          const c = students[0]!.course;
          await tx.notification.createMany({
            data: students.map((st) => ({
              userId: st.userId,
              type: 'schedule',
              title: `${c.code} ${body.title || body.kind.toLowerCase()} has moved`,
              body: `${c.title} · see the new time in your calendar`,
              link: '/calendar',
            })),
          });
        }
      }
      await this.audit.record(
        {
          institutionId: p.institutionId,
          actorId: p.userId,
          action: 'session.updated',
          entityType: 'class_session',
          entityId: id,
          before: {
            kind: s.kind,
            room: s.room,
            startsAt: s.startsAt.toISOString(),
            endsAt: s.endsAt.toISOString(),
          },
          after: body,
          ip: meta.ip,
          traceId: meta.traceId,
        },
        tx,
      );
    });
    return { id };
  }

  /** Cancel a session that hasn't been marked yet; a taken register is a record and stays. */
  async deleteSession(p: Principal, id: string, meta: RequestMeta) {
    const s = await this.loadSession(p.userId, id);
    await assertCourseTeacher(this.prisma, p.userId, s.courseId);
    if (s.takenAt) {
      throw new AppError(
        ErrorCode.INVALID_STATE_TRANSITION,
        'Attendance was taken for this session, so it stays on record.',
      );
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.classSession.delete({ where: { id } });
      await this.audit.record(
        {
          institutionId: p.institutionId,
          actorId: p.userId,
          action: 'session.cancelled',
          entityType: 'class_session',
          entityId: id,
          before: { courseId: s.courseId, kind: s.kind, startsAt: s.startsAt.toISOString() },
          ip: meta.ip,
          traceId: meta.traceId,
        },
        tx,
      );
    });
    return { id };
  }

  async session(userId: string, institutionId: string, id: string): Promise<SessionDetail> {
    const s = await this.loadSession(userId, id);
    const [loaded, t] = await Promise.all([
      loadClasses(this.prisma, [s.courseId]),
      threshold(this.prisma, institutionId),
    ]);
    const c = new ClassData(loaded, t);
    const session = c.d.sessions.find((x) => x.id === id)!;
    return {
      session: c.sessionItem(session),
      roster: c.students(s.courseId).map((student) => ({
        student,
        status: session.marks.find((m) => m.studentId === student.id)?.status ?? null,
        pct: c.attendance(student.id, s.courseId).pct,
      })),
      threshold: t,
    };
  }

  async save(p: Principal, id: string, body: SaveAttendance, meta: RequestMeta) {
    const s = await this.loadSession(p.userId, id);
    if (s.startsAt.getTime() - EARLY_MS > Date.now()) {
      throw new AppError(
        ErrorCode.INVALID_STATE_TRANSITION,
        "This session hasn't started yet. Take attendance once it begins.",
      );
    }
    const enrolled = await this.prisma.courseEnrolment.findMany({
      where: { courseId: s.courseId, status: 'ACTIVE' },
      select: { userId: true },
    });
    const ids = new Set(enrolled.map((e) => e.userId));
    const given = new Map(body.marks.map((m) => [m.studentId, m.status]));
    const strangers = [...given.keys()].filter((k) => !ids.has(k));
    if (strangers.length) {
      throw AppError.validation([
        { path: 'marks', code: 'invalid', message: 'Some students are not in this course.' },
      ]);
    }
    const t = await threshold(this.prisma, p.institutionId);
    const before = new ClassData(await loadClasses(this.prisma, [s.courseId]), t);
    const old = new Map(
      before.d.sessions.find((x) => x.id === id)!.marks.map((m) => [m.studentId, m.status]),
    );
    // Anyone not listed keeps their mark, or starts as present.
    const final = [...ids].map((studentId) => ({
      studentId,
      status: given.get(studentId) ?? old.get(studentId) ?? ('PRESENT' as const),
    }));
    const changed = final.filter((m) => old.has(m.studentId) && old.get(m.studentId) !== m.status);
    const correction = !!s.takenAt;

    await this.prisma.$transaction(async (tx) => {
      for (const m of final) {
        await tx.attendanceMark.upsert({
          where: { sessionId_studentId: { sessionId: id, studentId: m.studentId } },
          update:
            old.get(m.studentId) === m.status ? {} : { status: m.status, markedAt: new Date() },
          create: { sessionId: id, studentId: m.studentId, status: m.status },
        });
      }
      await tx.classSession.update({
        where: { id },
        data: { takenAt: s.takenAt ?? new Date(), takenById: s.takenById ?? p.userId },
      });
      await this.audit.record(
        {
          institutionId: p.institutionId,
          actorId: p.userId,
          action: correction ? 'attendance.corrected' : 'attendance.taken',
          entityType: 'class_session',
          entityId: id,
          before: correction
            ? {
                marks: changed.map((m) => ({
                  studentId: m.studentId,
                  status: old.get(m.studentId),
                })),
              }
            : undefined,
          after: correction
            ? { marks: changed }
            : {
                absent: final.filter((m) => m.status === 'ABSENT').length,
                late: final.filter((m) => m.status === 'LATE').length,
                total: final.length,
              },
          ip: meta.ip,
          traceId: meta.traceId,
        },
        tx,
      );
    });

    // Warn students who have just dropped below the threshold in this class.
    const after = new ClassData(await loadClasses(this.prisma, [s.courseId]), t);
    const course = after.course(s.courseId);
    const dropped = [...ids].filter((sid) => {
      const was = before.attendance(sid, s.courseId).pct;
      const now = after.attendance(sid, s.courseId).pct;
      return now != null && now < t && (was == null || was >= t);
    });
    // A class students can't see yet (draft) doesn't warn them.
    if (dropped.length && course.status === 'PUBLISHED') {
      await this.prisma.notification.createMany({
        data: dropped.map((sid) => ({
          userId: sid,
          type: 'attendance',
          title: `Attendance below ${t}% in ${course.code}`,
          body: `You are at ${after.attendance(sid, s.courseId).pct}% in ${course.title}.`,
          link: '/attendance',
        })),
      });
    }
    return {
      takenAt: (s.takenAt ?? new Date()).toISOString(),
      changed: correction ? changed.length : final.length,
      warned: dropped.length,
    };
  }
}
