import { Injectable } from '@nestjs/common';
import type { Person } from '@ailab/contracts';
import { AppError } from '../common/app-error.js';
import type { Principal } from '../iam/principal.js';
import { PrismaService } from '../prisma/prisma.service.js';

/** The caller, as messaging sees them. */
export interface Me {
  userId: string;
  institutionId: string;
  teacher: boolean;
  student: boolean;
}

export function meOf(p: Principal): Me {
  const has = (role: string) => p.roles.some((r) => r.role === role);
  const teacher = has('TEACHER');
  const student = has('STUDENT');
  if (!teacher && !student) throw AppError.forbidden('Messages are for students and teachers.');
  return { userId: p.userId, institutionId: p.institutionId, teacher, student };
}

export const personSelect = {
  id: true,
  fullName: true,
  studentProfile: { select: { registrationNo: true } },
  staffProfile: { select: { designation: true } },
} as const;

export function toPerson(u: {
  id: string;
  fullName: string;
  studentProfile: { registrationNo: string } | null;
  staffProfile: { designation: string | null } | null;
}): Person {
  return {
    id: u.id,
    name: u.fullName,
    role: u.studentProfile && !u.staffProfile ? 'STUDENT' : 'TEACHER',
    tag: u.studentProfile?.registrationNo ?? u.staffProfile?.designation ?? null,
  };
}

/** Sorted pair key: one private chat per two people. */
export const directKey = (a: string, b: string) => [a, b].sort().join(':');

/**
 * Who may talk to whom. Decided from shared courses on every request, never cached:
 * - teachers ↔ students of a course they teach;
 * - teachers ↔ teachers of the same college;
 * - students ↔ classmates in a course whose teachers allow it (on by default).
 * Only published courses count, and only active enrolments.
 */
@Injectable()
export class MessagingAccess {
  constructor(private readonly prisma: PrismaService) {}

  /** Published courses I teach or take, with who is in them. */
  async courses(me: Me) {
    const rows = await this.prisma.course.findMany({
      where: {
        institutionId: me.institutionId,
        status: 'PUBLISHED',
        OR: [
          { staff: { some: { userId: me.userId } } },
          { enrolments: { some: { userId: me.userId, status: 'ACTIVE' } } },
        ],
      },
      select: {
        id: true,
        code: true,
        title: true,
        tint: true,
        studentDirectMessages: true,
        staff: { select: { userId: true } },
        enrolments: { where: { status: 'ACTIVE' }, select: { userId: true } },
      },
      orderBy: { code: 'asc' },
    });
    return rows.map((c) => ({
      ...c,
      staffIds: c.staff.map((s) => s.userId),
      studentIds: c.enrolments.map((e) => e.userId),
      iTeach: c.staff.some((s) => s.userId === me.userId),
    }));
  }

  /** Everyone I may start a private chat with, and the course codes we share. */
  async reachable(me: Me): Promise<Map<string, Set<string>>> {
    const map = new Map<string, Set<string>>();
    const add = (id: string, code?: string) => {
      if (id === me.userId) return;
      const set = map.get(id) ?? new Set<string>();
      if (code) set.add(code);
      map.set(id, set);
    };
    for (const c of await this.courses(me)) {
      const iTake = c.studentIds.includes(me.userId);
      if (c.iTeach) {
        c.studentIds.forEach((id) => add(id, c.code));
        c.staffIds.forEach((id) => add(id, c.code));
      }
      if (iTake) {
        c.staffIds.forEach((id) => add(id, c.code));
        if (c.studentDirectMessages) c.studentIds.forEach((id) => add(id, c.code));
      }
    }
    if (me.teacher) {
      const teachers = await this.prisma.roleAssignment.findMany({
        where: {
          role: 'TEACHER',
          user: { institutionId: me.institutionId, status: 'ACTIVE' },
        },
        select: { userId: true },
      });
      teachers.forEach((t) => add(t.userId));
    }
    // Only people who can actually sign in.
    const active = await this.prisma.user.findMany({
      where: { id: { in: [...map.keys()] }, status: 'ACTIVE', institutionId: me.institutionId },
      select: { id: true },
    });
    const ok = new Set(active.map((u) => u.id));
    for (const id of map.keys()) if (!ok.has(id)) map.delete(id);
    return map;
  }

  async canDirect(me: Me, otherId: string) {
    return (await this.reachable(me)).has(otherId);
  }

  async isCourseStaff(userId: string, courseId: string | null) {
    if (!courseId) return false;
    return (await this.prisma.courseStaff.count({ where: { userId, courseId } })) > 0;
  }

  /** Teachers and active students of a course: a class channel's audience. */
  async classAudience(courseId: string) {
    const [staff, students] = await Promise.all([
      this.prisma.courseStaff.findMany({ where: { courseId }, select: { userId: true } }),
      this.prisma.courseEnrolment.findMany({
        where: { courseId, status: 'ACTIVE' },
        select: { userId: true },
      }),
    ]);
    return { staff: staff.map((s) => s.userId), students: students.map((s) => s.userId) };
  }

  /**
   * Makes sure every published course I belong to has its channel, and that I have a seat in
   * it. Called when the inbox loads; cheap when nothing is missing.
   */
  async syncClassChannels(me: Me, courses?: Awaited<ReturnType<MessagingAccess['courses']>>) {
    const mine = courses ?? (await this.courses(me));
    if (!mine.length) return;
    const ids = mine.map((c) => c.id);
    await this.prisma.conversation.createMany({
      data: ids.map((courseId) => ({
        institutionId: me.institutionId,
        kind: 'CLASS' as const,
        courseId,
      })),
      skipDuplicates: true,
    });
    const channels = await this.prisma.conversation.findMany({
      where: { kind: 'CLASS', courseId: { in: ids } },
      select: { id: true, courseId: true },
    });
    const teach = new Set(mine.filter((c) => c.iTeach).map((c) => c.id));
    await this.prisma.conversationMember.createMany({
      data: channels.map((ch) => ({
        conversationId: ch.id,
        userId: me.userId,
        role: teach.has(ch.courseId!) ? ('ADMIN' as const) : ('MEMBER' as const),
      })),
      skipDuplicates: true,
    });
    // Back in a course after leaving it: the seat comes back.
    await this.prisma.conversationMember.updateMany({
      where: {
        userId: me.userId,
        conversationId: { in: channels.map((c) => c.id) },
        leftAt: { not: null },
      },
      data: { leftAt: null },
    });
  }

  /**
   * A conversation I may see, with my seat. Anything else is "not found", so ids can't be
   * probed. Class channels are checked against the course itself, not only the seat.
   */
  async open(me: Me, id: string) {
    const conv = await this.prisma.conversation.findFirst({
      where: { id, institutionId: me.institutionId },
      include: {
        course: {
          select: {
            id: true,
            code: true,
            title: true,
            tint: true,
            status: true,
            studentDirectMessages: true,
          },
        },
      },
    });
    if (!conv) throw AppError.notFound('Conversation');
    let staff = false;
    if (conv.kind === 'CLASS') {
      const [s, e] = await Promise.all([
        this.prisma.courseStaff.count({ where: { courseId: conv.courseId!, userId: me.userId } }),
        this.prisma.courseEnrolment.count({
          where: { courseId: conv.courseId!, userId: me.userId, status: 'ACTIVE' },
        }),
      ]);
      staff = s > 0;
      if (conv.course?.status !== 'PUBLISHED' || (!s && !e))
        throw AppError.notFound('Conversation');
      await this.prisma.conversationMember.upsert({
        where: { conversationId_userId: { conversationId: id, userId: me.userId } },
        create: { conversationId: id, userId: me.userId, role: staff ? 'ADMIN' : 'MEMBER' },
        update: { leftAt: null },
      });
    } else {
      staff = await this.isCourseStaff(me.userId, conv.courseId);
    }
    const seat = await this.prisma.conversationMember.findUnique({
      where: { conversationId_userId: { conversationId: id, userId: me.userId } },
    });
    if (!seat || seat.leftAt) throw AppError.notFound('Conversation');
    return { conv, seat, staff };
  }

  /** What I may do here. */
  async rights(
    me: Me,
    ctx: Awaited<ReturnType<MessagingAccess['open']>>,
    reachable?: Map<string, Set<string>>,
  ) {
    const { conv, seat, staff } = ctx;
    const archived = !!conv.archivedAt;
    if (conv.kind === 'DIRECT') {
      const other = conv.directKey!.split(':').find((x) => x !== me.userId) ?? me.userId;
      const ok = reachable ? reachable.has(other) : await this.canDirect(me, other);
      return { post: ok && !archived, manage: false, moderate: false, leave: false };
    }
    const admin = seat.role === 'OWNER' || seat.role === 'ADMIN';
    if (conv.kind === 'CLASS') {
      return {
        post: !archived && (conv.posting === 'EVERYONE' || staff),
        manage: staff,
        moderate: staff,
        leave: false,
      };
    }
    return {
      post: !archived && (conv.posting === 'EVERYONE' || admin || staff || me.teacher),
      manage: admin || staff,
      moderate: (admin && me.teacher) || staff,
      leave: true,
    };
  }

  /** Who should hear about activity in this conversation. */
  async audience(conv: { id: string; kind: string; courseId: string | null }) {
    if (conv.kind === 'CLASS') {
      const a = await this.classAudience(conv.courseId!);
      return [...a.staff, ...a.students];
    }
    const seats = await this.prisma.conversationMember.findMany({
      where: { conversationId: conv.id, leftAt: null },
      select: { userId: true },
    });
    return seats.map((s) => s.userId);
  }
}
