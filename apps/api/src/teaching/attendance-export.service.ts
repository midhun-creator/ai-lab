import { Injectable } from '@nestjs/common';
import {
  ErrorCode,
  type AttendanceExportQuerySchema,
  type AttendanceExportSummary,
} from '@ailab/contracts';
import type { z } from 'zod';
import { AuditService } from '../audit/audit.service.js';
import { AppError } from '../common/app-error.js';
import type { RequestMeta } from '../common/decorators.js';
import { buildXlsx, colName, type XCell, XStyle } from '../common/xlsx.js';
import type { Principal } from '../iam/principal.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { staffRole } from './class-data.js';

type Query = z.output<typeof AttendanceExportQuerySchema>;

const KIND = { LECTURE: 'Lecture', LAB: 'Lab', TUTORIAL: 'Tutorial' } as const;
const STATUS = {
  PRESENT: { label: 'Present', s: XStyle.present },
  ABSENT: { label: 'Absent', s: XStyle.absent },
  LATE: { label: 'Late', s: XStyle.late },
  EXCUSED: { label: 'Excused', s: XStyle.excused },
} as const;

/** Milliseconds the zone is ahead of UTC at `at`. */
function zoneOffset(at: number, timeZone: string) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })
      .formatToParts(new Date(at))
      .map((p) => [p.type, p.value]),
  );
  const asUtc = Date.UTC(
    +parts.year!,
    +parts.month! - 1,
    +parts.day!,
    +parts.hour!,
    +parts.minute!,
    +parts.second!,
  );
  return asUtc - Math.floor(at / 1000) * 1000;
}

/** Midnight at the start of `day` (YYYY-MM-DD) in the zone, as an instant. */
export function startOfDay(day: string, timeZone: string) {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  const guess = Date.UTC(y, m - 1, d);
  const first = guess - zoneOffset(guess, timeZone);
  return new Date(guess - zoneOffset(first, timeZone));
}

const addDays = (day: string, n: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);

/**
 * Attendance as an Excel workbook, for one session or a date range. Only saved registers go
 * in: a session nobody has taken attendance for is left out and counted, so the teacher is
 * told rather than handed blanks. Same access as the register: staff on the course.
 */
@Injectable()
export class AttendanceExportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  private async scope(userId: string, courseId: string, q: Query) {
    await staffRole(this.prisma, userId, courseId);
    const course = await this.prisma.course.findUniqueOrThrow({
      where: { id: courseId },
      include: {
        institution: { select: { timezone: true } },
        department: { select: { name: true } },
        semester: { select: { label: true } },
        staff: { include: { user: { select: { fullName: true } } } },
      },
    });
    const tz = course.institution.timezone;
    let where;
    let range: { from: string; to: string } | null = null;
    if (q.sessionId) {
      // Another course's session looks the same as a missing one.
      const s = await this.prisma.classSession.findFirst({ where: { id: q.sessionId, courseId } });
      if (!s) throw AppError.notFound('Session');
      where = { id: s.id };
    } else {
      range = { from: q.from!, to: q.to! };
      where = {
        courseId,
        startsAt: { gte: startOfDay(range.from, tz), lt: startOfDay(addDays(range.to, 1), tz) },
      };
    }
    const sessions = await this.prisma.classSession.findMany({
      where,
      orderBy: { startsAt: 'asc' },
      include: {
        takenBy: { select: { fullName: true } },
        marks: {
          include: {
            student: {
              select: {
                id: true,
                fullName: true,
                username: true,
                studentProfile: { select: { registrationNo: true } },
              },
            },
          },
        },
      },
    });
    const saved = sessions.filter((s) => s.takenAt);
    const students = new Map<string, (typeof saved)[number]['marks'][number]['student']>();
    for (const s of saved) for (const m of s.marks) students.set(m.student.id, m.student);
    const fmtDay = (d: Date | string) =>
      new Intl.DateTimeFormat('en-GB', {
        timeZone: tz,
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      }).format(typeof d === 'string' ? startOfDay(d, tz) : d);
    const isoDay = (d: Date) =>
      new Intl.DateTimeFormat('en-CA', {
        timeZone: tz,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(d);
    const safeCode = course.code.replace(/[^A-Za-z0-9-]+/g, '-');
    const filename = range
      ? `attendance-${safeCode}-${range.from}-to-${range.to}.xlsx`
      : `attendance-${safeCode}-${sessions[0] ? `${isoDay(sessions[0].startsAt)}-${KIND[sessions[0].kind].toLowerCase()}` : 'session'}.xlsx`;
    return {
      course,
      tz,
      range,
      sessions,
      saved,
      unsaved: sessions.length - saved.length,
      students: [...students.values()].sort(
        (a, b) =>
          (a.studentProfile?.registrationNo ?? a.username).localeCompare(
            b.studentProfile?.registrationNo ?? b.username,
          ) || a.fullName.localeCompare(b.fullName),
      ),
      filename,
      fmtDay,
    };
  }

  async summary(userId: string, courseId: string, q: Query): Promise<AttendanceExportSummary> {
    const s = await this.scope(userId, courseId, q);
    return {
      saved: s.saved.length,
      unsaved: s.unsaved,
      students: s.students.length,
      filename: s.filename,
    };
  }

  async export(p: Principal, courseId: string, q: Query, meta: RequestMeta) {
    const s = await this.scope(p.userId, courseId, q);
    if (!s.saved.length) {
      throw new AppError(
        ErrorCode.INVALID_STATE_TRANSITION,
        q.sessionId
          ? "This session's attendance hasn't been saved yet, so there is nothing to export."
          : s.unsaved
            ? `No saved attendance in this range. ${s.unsaved} session${s.unsaved === 1 ? ' has' : 's have'} not been taken yet.`
            : 'No sessions in this range.',
      );
    }
    const { course, tz } = s;
    const time = new Intl.DateTimeFormat('en-GB', {
      timeZone: tz,
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    });
    const weekday = new Intl.DateTimeFormat('en-GB', { timeZone: tz, weekday: 'short' });
    const stamp = (d: Date) => `${s.fmtDay(d)} ${time.format(d)}`;
    const teachers = course.staff.map((x) => x.user.fullName).join(', ');
    const period = s.range
      ? `${s.fmtDay(s.range.from)} to ${s.fmtDay(s.range.to)}`
      : `${weekday.format(s.saved[0]!.startsAt)} ${stamp(s.saved[0]!.startsAt)}`;
    const head = (cols: number): { rows: XCell[][]; merges: string[] } => {
      const last = colName(Math.max(cols, 6) - 1);
      const rows: XCell[][] = [
        [{ v: `Attendance · ${course.code} ${course.title}`, s: XStyle.title }],
        [
          {
            v: `${course.department.name} · ${course.semester.label} · ${teachers}`,
            s: XStyle.subtle,
          },
        ],
        [
          {
            v: `${period} · ${s.saved.length} saved session${s.saved.length === 1 ? '' : 's'} · ${s.students.length} students · exported ${stamp(new Date())} (${tz})`,
            s: XStyle.subtle,
          },
        ],
        [
          {
            v: s.unsaved
              ? `Only saved registers are included. ${s.unsaved} session${s.unsaved === 1 ? '' : 's'} in this range ${s.unsaved === 1 ? 'was' : 'were'} not taken and ${s.unsaved === 1 ? 'is' : 'are'} left out.`
              : 'Only saved registers are included. Late counts as attended; excused is left out of the percentage.',
            s: XStyle.subtle,
          },
        ],
        [],
      ];
      return { rows, merges: [1, 2, 3, 4].map((r) => `A${r}:${last}${r}`) };
    };

    // Sheet 1: students down, sessions across, totals at the end.
    const sessionCols = s.saved.map(
      (x) =>
        `${weekday.format(x.startsAt)} ${s.fmtDay(x.startsAt)}\n${time.format(x.startsAt)} · ${KIND[x.kind]}`,
    );
    const header = [
      'Reg. no',
      'Student',
      ...sessionCols,
      'Present',
      'Late',
      'Absent',
      'Excused',
      'Attendance %',
    ];
    const register = head(header.length);
    const byStudent = new Map(
      s.saved.map((x) => [x.id, new Map(x.marks.map((m) => [m.studentId, m.status]))]),
    );
    const body = s.students.map((st) => {
      const counts = { PRESENT: 0, ABSENT: 0, LATE: 0, EXCUSED: 0 };
      const cells: XCell[] = s.saved.map((x) => {
        const m = byStudent.get(x.id)!.get(st.id);
        if (!m) return { v: 'Not on roll', s: XStyle.subtle };
        counts[m]++;
        return { v: STATUS[m].label, s: STATUS[m].s };
      });
      const counted = counts.PRESENT + counts.LATE + counts.ABSENT;
      const pct = counted
        ? Math.round(((counts.PRESENT + counts.LATE) / counted) * 1000) / 10
        : null;
      return [
        st.studentProfile?.registrationNo ?? st.username,
        st.fullName,
        ...cells,
        counts.PRESENT,
        counts.LATE,
        counts.ABSENT,
        counts.EXCUSED,
        pct === null ? '—' : { v: pct, s: XStyle.percent },
      ] as XCell[];
    });
    const registerSheet = {
      name: 'Register',
      rows: [...register.rows, header.map((h) => ({ v: h, s: XStyle.header })), ...body],
      widths: [
        14,
        Math.min(36, Math.max(18, ...s.students.map((x) => x.fullName.length + 2))),
        ...sessionCols.map(() => 17),
        9,
        7,
        8,
        9,
        13,
      ],
      merges: register.merges,
      freezeRow: register.rows.length + 1,
      freezeCol: 2,
      heights: { [register.rows.length + 1]: 32 },
    };

    // Sheet 2: one row per session, with who took it and the counts.
    const sHeader = [
      'Date',
      'Day',
      'Start',
      'End',
      'Type',
      'Title',
      'Room',
      'Taken by',
      'Saved at',
      'Present',
      'Late',
      'Absent',
      'Excused',
    ];
    const sHead = head(sHeader.length);
    const sessionsSheet = {
      name: 'Sessions',
      rows: [
        ...sHead.rows,
        sHeader.map((h) => ({ v: h, s: XStyle.header })),
        ...s.saved.map((x) => {
          const n = (st: string) => x.marks.filter((m) => m.status === st).length;
          return [
            s.fmtDay(x.startsAt),
            weekday.format(x.startsAt),
            time.format(x.startsAt),
            time.format(x.endsAt),
            KIND[x.kind],
            x.title,
            x.room,
            x.takenBy?.fullName ?? '',
            stamp(x.takenAt!),
            n('PRESENT'),
            n('LATE'),
            n('ABSENT'),
            n('EXCUSED'),
          ] as XCell[];
        }),
      ],
      widths: [13, 6, 7, 7, 10, 24, 12, 22, 18, 9, 7, 8, 9],
      merges: sHead.merges,
      freezeRow: sHead.rows.length + 1,
    };

    const file = buildXlsx([registerSheet, sessionsSheet]);
    await this.audit.record({
      institutionId: p.institutionId,
      actorId: p.userId,
      action: 'attendance.exported',
      entityType: 'course',
      entityId: courseId,
      after: {
        sessions: s.saved.length,
        students: s.students.length,
        ...(s.range ?? { sessionId: q.sessionId }),
      },
      ip: meta.ip,
      traceId: meta.traceId,
    });
    return { file, filename: s.filename };
  }
}
