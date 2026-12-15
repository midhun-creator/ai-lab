import { Injectable } from '@nestjs/common';
import {
  type AddMembersSchema,
  type ConversationDetail,
  type ConversationSummary,
  type CreateGroupSchema,
  type EditMessageSchema,
  ErrorCode,
  type Inbox,
  MESSAGE_EDIT_MINUTES,
  type MemberPrefsSchema,
  type MessageAttachment,
  type MessageDirectory,
  type MessageItem,
  type MessagePage,
  type SendMessageSchema,
  type UpdateConversationSchema,
} from '@ailab/contracts';
import type { z } from 'zod';
import { AuditService } from '../audit/audit.service.js';
import { AppError } from '../common/app-error.js';
import type { RequestMeta } from '../common/decorators.js';
import type { Prisma } from '../generated/prisma/client.js';
import { SettingsService } from '../settings/settings.service.js';
import { PrismaService, type Tx } from '../prisma/prisma.service.js';
import { MessageBus } from './message-bus.js';
import { directKey, type Me, MessagingAccess, personSelect, toPerson } from './messaging-access.js';

type Out<T extends z.ZodType> = z.output<T>;

const PAGE = 40;

export const messageInclude = {
  sender: { select: personSelect },
  replyTo: {
    select: {
      id: true,
      body: true,
      deletedAt: true,
      sender: { select: { fullName: true } },
      attachments: { select: { file: { select: { filename: true, contentType: true } } } },
    },
  },
  attachments: {
    orderBy: { position: 'asc' },
    select: { file: { select: { id: true, filename: true, sizeBytes: true, contentType: true } } },
  },
  reactions: {
    orderBy: { createdAt: 'asc' },
    select: { emoji: true, userId: true, user: { select: { fullName: true } } },
  },
} satisfies Prisma.MessageInclude;

type MessageRow = Prisma.MessageGetPayload<{ include: typeof messageInclude }>;

export function attachmentOf(f: {
  id: string;
  filename: string;
  sizeBytes: number;
  contentType: string;
}): MessageAttachment {
  return {
    id: f.id,
    filename: f.filename,
    sizeBytes: f.sizeBytes,
    contentType: f.contentType,
    kind: f.contentType.startsWith('image/') ? 'image' : 'pdf',
  };
}

/** One line for the inbox and reply quotes. */
function preview(
  body: string,
  deleted: boolean,
  files: { filename: string; contentType: string }[],
): string {
  if (deleted) return 'Message removed';
  const line = body.replace(/\s+/g, ' ').trim();
  if (line) return line.length > 140 ? `${line.slice(0, 139)}…` : line;
  if (!files.length) return '';
  if (files.every((f) => f.contentType.startsWith('image/')))
    return files.length === 1 ? 'Photo' : `${files.length} photos`;
  return files.length === 1 ? files[0]!.filename : `${files.length} files`;
}

/**
 * Messages for students and teachers: private chats, groups and class channels. One service
 * for both roles; permissions come from MessagingAccess and travel with the data.
 */
@Injectable()
export class MessagesService {
  /** Recently used client ids, so a retried send doesn't post twice. */
  private readonly sent = new Map<string, { id: string; at: number }>();
  private readonly typingAt = new Map<string, number>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly access: MessagingAccess,
    private readonly bus: MessageBus,
    private readonly audit: AuditService,
    private readonly settings: SettingsService,
  ) {}

  /* ───────────── Mapping ───────────── */

  toItem(m: MessageRow, me: string): MessageItem {
    const deleted = !!m.deletedAt;
    const reactions = new Map<string, { count: number; mine: boolean; names: string[] }>();
    if (!deleted)
      for (const r of m.reactions) {
        const x = reactions.get(r.emoji) ?? { count: 0, mine: false, names: [] };
        x.count += 1;
        x.mine ||= r.userId === me;
        x.names.push(r.user.fullName);
        reactions.set(r.emoji, x);
      }
    return {
      id: m.id,
      conversationId: m.conversationId,
      sender: m.sender ? toPerson(m.sender) : null,
      body: deleted ? '' : m.body,
      system: m.system,
      createdAt: m.createdAt.toISOString(),
      editedAt: m.editedAt?.toISOString() ?? null,
      deleted,
      replyTo: m.replyTo
        ? {
            id: m.replyTo.id,
            senderName: m.replyTo.sender?.fullName ?? null,
            preview: preview(
              m.replyTo.body,
              !!m.replyTo.deletedAt,
              m.replyTo.attachments.map((a) => a.file),
            ),
            deleted: !!m.replyTo.deletedAt,
          }
        : null,
      attachments: deleted ? [] : m.attachments.map((a) => attachmentOf(a.file)),
      reactions: [...reactions].map(([emoji, x]) => ({ emoji, ...x })),
    };
  }

  /** Sends each recipient their own view (`mine` on reactions differs per person). */
  private async broadcast(
    conv: { id: string; kind: string; courseId: string | null },
    messageId: string,
    type: 'message' | 'message_updated',
  ) {
    const row = await this.prisma.message.findUniqueOrThrow({
      where: { id: messageId },
      include: messageInclude,
    });
    for (const userId of await this.access.audience(conv)) {
      this.bus.publish([userId], { type, message: this.toItem(row, userId) });
    }
  }

  private async notifyChanged(
    conv: { id: string; kind: string; courseId: string | null },
    extra: string[] = [],
  ) {
    this.bus.publish([...(await this.access.audience(conv)), ...extra], {
      type: 'conversation',
      conversationId: conv.id,
    });
  }

  private async systemLine(tx: Tx, conversationId: string, body: string) {
    const m = await tx.message.create({ data: { conversationId, body, system: true } });
    await tx.conversation.update({
      where: { id: conversationId },
      data: { lastMessageAt: m.createdAt },
    });
    return m;
  }

  private async name(userId: string) {
    return (
      await this.prisma.user.findUniqueOrThrow({
        where: { id: userId },
        select: { fullName: true },
      })
    ).fullName;
  }

  /* ───────────── Inbox ───────────── */

  async inbox(me: Me): Promise<Inbox> {
    const courses = await this.access.courses(me);
    await this.access.syncClassChannels(me, courses);
    const myCourseIds = new Set(courses.map((c) => c.id));

    const seats = await this.prisma.conversationMember.findMany({
      where: { userId: me.userId, leftAt: null, conversation: { institutionId: me.institutionId } },
      include: {
        conversation: {
          include: { course: { select: { id: true, code: true, title: true, tint: true } } },
        },
      },
    });
    // A channel of a course I no longer belong to stays out of sight.
    const live = seats.filter(
      (s) => s.conversation.kind !== 'CLASS' || myCourseIds.has(s.conversation.courseId!),
    );
    const ids = live.map((s) => s.conversationId);
    if (!ids.length) return { conversations: [], unread: 0 };

    const [unreadRows, lastIds, members, reachable] = await Promise.all([
      this.prisma.$queryRaw<{ conversation_id: string; n: bigint }[]>`
        SELECT m.conversation_id, count(*) AS n
        FROM messages m
        JOIN conversation_members cm
          ON cm.conversation_id = m.conversation_id AND cm.user_id = ${me.userId}::uuid
        WHERE m.conversation_id = ANY(${ids}::uuid[])
          AND m.created_at > coalesce(cm.last_read_at, cm.joined_at)
          AND m.system = false AND m.deleted_at IS NULL
          AND (m.sender_id IS NULL OR m.sender_id <> ${me.userId}::uuid)
        GROUP BY m.conversation_id`,
      this.prisma.$queryRaw<{ id: string }[]>`
        SELECT DISTINCT ON (conversation_id) id
        FROM messages
        WHERE conversation_id = ANY(${ids}::uuid[])
        ORDER BY conversation_id, created_at DESC`,
      this.prisma.conversationMember.findMany({
        where: {
          conversationId: {
            in: live.filter((s) => s.conversation.kind !== 'CLASS').map((s) => s.conversationId),
          },
          leftAt: null,
        },
        select: { conversationId: true, user: { select: personSelect } },
        orderBy: { joinedAt: 'asc' },
      }),
      this.access.reachable(me),
    ]);
    const unread = new Map(unreadRows.map((r) => [r.conversation_id, Number(r.n)]));
    const lasts = await this.prisma.message.findMany({
      where: { id: { in: lastIds.map((r) => r.id) } },
      select: {
        id: true,
        conversationId: true,
        body: true,
        system: true,
        deletedAt: true,
        createdAt: true,
        senderId: true,
        sender: { select: { fullName: true } },
        attachments: { select: { file: { select: { filename: true, contentType: true } } } },
      },
    });
    const last = new Map(lasts.map((m) => [m.conversationId, m]));
    const byConv = new Map<string, (typeof members)[number]['user'][]>();
    for (const m of members) {
      const list = byConv.get(m.conversationId) ?? [];
      list.push(m.user);
      byConv.set(m.conversationId, list);
    }

    const out: ConversationSummary[] = [];
    let total = 0;
    for (const s of live) {
      const c = s.conversation;
      const course = courses.find((x) => x.id === c.courseId);
      const people = byConv.get(c.id) ?? [];
      const otherUser =
        c.kind === 'DIRECT' ? (people.find((u) => u.id !== me.userId) ?? null) : null;
      const n = unread.get(c.id) ?? 0;
      const l = last.get(c.id);
      if (s.hidden && !n) continue;
      if (!s.muted) total += n;
      const staff = !!course?.iTeach;
      const admin = s.role === 'OWNER' || s.role === 'ADMIN';
      const canPost =
        !c.archivedAt &&
        (c.kind === 'DIRECT'
          ? !!otherUser && reachable.has(otherUser.id)
          : c.kind === 'CLASS'
            ? c.posting === 'EVERYONE' || staff
            : c.posting === 'EVERYONE' || admin || staff || me.teacher);
      out.push({
        id: c.id,
        kind: c.kind,
        title:
          c.kind === 'DIRECT'
            ? (otherUser?.fullName ?? 'Former member')
            : c.kind === 'CLASS'
              ? (c.course?.title ?? 'Class')
              : (c.title ?? 'Group'),
        course: c.course,
        other: otherUser ? toPerson(otherUser) : null,
        faces:
          c.kind === 'CLASS'
            ? []
            : people
                .filter((u) => u.id !== me.userId)
                .slice(0, 4)
                .map((u) => ({ id: u.id, name: u.fullName })),
        memberCount:
          c.kind === 'CLASS'
            ? new Set([...(course?.staffIds ?? []), ...(course?.studentIds ?? [])]).size
            : people.length,
        lastMessage: l
          ? {
              id: l.id,
              preview: preview(
                l.body,
                !!l.deletedAt,
                l.attachments.map((a) => a.file),
              ),
              senderId: l.senderId,
              senderName: l.sender?.fullName ?? null,
              at: l.createdAt.toISOString(),
              system: l.system,
            }
          : null,
        unread: n,
        pinned: s.pinned,
        muted: s.muted,
        open: c.open,
        posting: c.posting,
        myRole: s.role,
        canPost,
        archived: !!c.archivedAt,
        online: otherUser ? this.bus.online(otherUser.id) : false,
        activeAt: (c.lastMessageAt ?? c.createdAt).toISOString(),
      });
    }
    out.sort((a, b) => b.activeAt.localeCompare(a.activeAt));
    return { conversations: out, unread: total };
  }

  async directory(me: Me): Promise<MessageDirectory> {
    const [reachable, courses] = await Promise.all([
      this.access.reachable(me),
      this.access.courses(me),
    ]);
    const users = await this.prisma.user.findMany({
      where: { id: { in: [...reachable.keys()] } },
      select: personSelect,
      orderBy: { fullName: 'asc' },
    });
    const keys = users.map((u) => directKey(me.userId, u.id));
    const existing = await this.prisma.conversation.findMany({
      where: { directKey: { in: keys } },
      select: { id: true, directKey: true },
    });
    const byKey = new Map(existing.map((c) => [c.directKey, c.id]));
    const groups = await this.prisma.conversation.findMany({
      where: {
        kind: 'GROUP',
        open: true,
        archivedAt: null,
        courseId: { in: courses.map((c) => c.id) },
        members: { none: { userId: me.userId, leftAt: null } },
      },
      include: {
        course: { select: { id: true, code: true, title: true, tint: true } },
        _count: { select: { members: { where: { leftAt: null } } } },
      },
      orderBy: { createdAt: 'desc' },
    });
    return {
      people: users.map((u) => ({
        ...toPerson(u),
        courses: [...(reachable.get(u.id) ?? [])].sort(),
        conversationId: byKey.get(directKey(me.userId, u.id)) ?? null,
      })),
      courses: courses.map((c) => ({
        id: c.id,
        code: c.code,
        title: c.title,
        tint: c.tint,
        staff: c.iTeach,
      })),
      groups: groups.map((g) => ({
        id: g.id,
        title: g.title ?? 'Group',
        description: g.description,
        course: g.course,
        memberCount: g._count.members,
      })),
      canCreateGroups: me.teacher,
    };
  }

  /* ───────────── Starting conversations ───────────── */

  async startDirect(me: Me, otherId: string): Promise<{ id: string }> {
    if (me.student && !me.teacher)
      await this.settings.assertStudentFeature(me.institutionId, 'directMessages');
    if (otherId === me.userId)
      throw AppError.validation([
        { path: 'userId', code: 'invalid', message: 'Pick someone else.' },
      ]);
    if (!(await this.access.canDirect(me, otherId)))
      throw AppError.forbidden('You can’t message this person.');
    const key = directKey(me.userId, otherId);
    const found = await this.prisma.conversation.findUnique({ where: { directKey: key } });
    if (found) {
      await this.prisma.conversationMember.updateMany({
        where: { conversationId: found.id, userId: me.userId },
        data: { hidden: false, leftAt: null },
      });
      return { id: found.id };
    }
    try {
      const c = await this.prisma.conversation.create({
        data: {
          institutionId: me.institutionId,
          kind: 'DIRECT',
          directKey: key,
          createdById: me.userId,
          members: { create: [{ userId: me.userId }, { userId: otherId }] },
        },
      });
      return { id: c.id };
    } catch (err) {
      // Both people opened the chat at the same moment.
      if ((err as { code?: string }).code === 'P2002') {
        const c = await this.prisma.conversation.findUniqueOrThrow({ where: { directKey: key } });
        return { id: c.id };
      }
      throw err;
    }
  }

  /** People who may be put in a group: the course's people, or anyone I may message. */
  private async allowedMembers(me: Me, courseId: string | null, ids: string[]) {
    if (!ids.length) return [];
    let allowed: Set<string>;
    if (courseId) {
      const a = await this.access.classAudience(courseId);
      allowed = new Set([...a.staff, ...a.students]);
    } else {
      allowed = new Set((await this.access.reachable(me)).keys());
    }
    const bad = ids.filter((id) => id !== me.userId && !allowed.has(id));
    if (bad.length)
      throw AppError.validation(
        [
          {
            path: 'memberIds',
            code: 'invalid',
            message: 'Some people can’t be added to this group.',
          },
        ],
        'Some people can’t be added to this group.',
      );
    return [...new Set(ids.filter((id) => id !== me.userId))];
  }

  async createGroup(me: Me, dto: Out<typeof CreateGroupSchema>, meta: RequestMeta) {
    if (!me.teacher) throw AppError.forbidden('Only teachers can create groups.');
    if (dto.courseId) {
      const course = await this.prisma.course.findFirst({
        where: {
          id: dto.courseId,
          institutionId: me.institutionId,
          status: { not: 'ARCHIVED' },
          staff: { some: { userId: me.userId } },
        },
      });
      if (!course) throw AppError.notFound('Course');
    } else if (dto.open) {
      throw AppError.validation([
        {
          path: 'open',
          code: 'invalid',
          message: 'Pick a course so its students can find the group.',
        },
      ]);
    }
    const memberIds = await this.allowedMembers(me, dto.courseId, dto.memberIds);
    const myName = await this.name(me.userId);
    const conv = await this.prisma.$transaction(async (tx) => {
      const c = await tx.conversation.create({
        data: {
          institutionId: me.institutionId,
          kind: 'GROUP',
          title: dto.title,
          description: dto.description,
          courseId: dto.courseId,
          open: dto.open,
          posting: dto.posting,
          createdById: me.userId,
          members: {
            create: [
              { userId: me.userId, role: 'OWNER' },
              ...memberIds.map((userId) => ({ userId })),
            ],
          },
        },
      });
      await this.systemLine(tx, c.id, `${myName} created the group`);
      await this.audit.record(
        {
          institutionId: me.institutionId,
          actorId: me.userId,
          action: 'conversation.group_created',
          entityType: 'conversation',
          entityId: c.id,
          after: {
            title: c.title,
            courseId: c.courseId,
            members: memberIds.length + 1,
            open: c.open,
            posting: c.posting,
          },
          ip: meta.ip,
          traceId: meta.traceId,
        },
        tx,
      );
      return c;
    });
    await this.notifyChanged(conv);
    return { id: conv.id };
  }

  async join(me: Me, id: string) {
    const conv = await this.prisma.conversation.findFirst({
      where: { id, institutionId: me.institutionId, kind: 'GROUP', open: true, archivedAt: null },
    });
    if (!conv?.courseId) throw AppError.notFound('Group');
    const a = await this.access.classAudience(conv.courseId);
    if (![...a.staff, ...a.students].includes(me.userId)) throw AppError.notFound('Group');
    const myName = await this.name(me.userId);
    await this.prisma.$transaction(async (tx) => {
      await tx.conversationMember.upsert({
        where: { conversationId_userId: { conversationId: id, userId: me.userId } },
        create: { conversationId: id, userId: me.userId },
        update: { leftAt: null, hidden: false, joinedAt: new Date(), role: 'MEMBER' },
      });
      await this.systemLine(tx, id, `${myName} joined`);
    });
    await this.notifyChanged(conv);
    return { id };
  }

  /* ───────────── One conversation ───────────── */

  async detail(me: Me, id: string): Promise<ConversationDetail> {
    const ctx = await this.access.open(me, id);
    const { conv } = ctx;
    const can = await this.access.rights(me, ctx);
    const summary = (await this.inbox(me)).conversations.find((c) => c.id === id);
    const seats = await this.prisma.conversationMember.findMany({
      where: { conversationId: id, leftAt: null },
      select: { userId: true, role: true, lastReadAt: true, user: { select: personSelect } },
    });
    let members: ConversationDetail['members'];
    const staffIds = conv.courseId
      ? new Set((await this.access.classAudience(conv.courseId)).staff)
      : new Set<string>();
    if (conv.kind === 'CLASS') {
      const a = await this.access.classAudience(conv.courseId!);
      const users = await this.prisma.user.findMany({
        where: { id: { in: [...a.staff, ...a.students] } },
        select: personSelect,
        orderBy: { fullName: 'asc' },
      });
      const read = new Map(seats.map((s) => [s.userId, s.lastReadAt]));
      members = users.map((u) => ({
        person: toPerson(u),
        role: staffIds.has(u.id) ? 'ADMIN' : 'MEMBER',
        staff: staffIds.has(u.id),
        lastReadAt: read.get(u.id)?.toISOString() ?? null,
        online: this.bus.online(u.id),
      }));
    } else {
      members = seats
        .map((s) => ({
          person: toPerson(s.user),
          role: s.role,
          staff: staffIds.has(s.userId),
          lastReadAt: s.lastReadAt?.toISOString() ?? null,
          online: this.bus.online(s.userId),
        }))
        .sort((a, b) => a.person.name.localeCompare(b.person.name));
    }
    const files = await this.prisma.messageAttachment.findMany({
      where: { message: { conversationId: id, deletedAt: null } },
      orderBy: { message: { createdAt: 'desc' } },
      take: 30,
      select: {
        file: { select: { id: true, filename: true, sizeBytes: true, contentType: true } },
        message: { select: { id: true, createdAt: true, sender: { select: { fullName: true } } } },
      },
    });
    if (!summary) throw AppError.notFound('Conversation');
    const creator = conv.createdById ? await this.name(conv.createdById) : null;
    return {
      summary,
      description: conv.description,
      createdBy: creator,
      createdAt: conv.createdAt.toISOString(),
      members,
      files: files.map((f) => ({
        ...attachmentOf(f.file),
        messageId: f.message.id,
        at: f.message.createdAt.toISOString(),
        senderName: f.message.sender?.fullName ?? null,
      })),
      can,
      studentDirectMessages:
        conv.kind === 'CLASS' && ctx.staff ? (conv.course?.studentDirectMessages ?? true) : null,
    };
  }

  async update(me: Me, id: string, dto: Out<typeof UpdateConversationSchema>, meta: RequestMeta) {
    const ctx = await this.access.open(me, id);
    const { conv } = ctx;
    const can = await this.access.rights(me, ctx);
    if (!can.manage)
      throw AppError.forbidden(
        'Only the group’s owner, admins and the course’s teachers can change it.',
      );
    if (
      conv.kind === 'CLASS' &&
      (dto.title !== undefined || dto.open !== undefined || dto.archived !== undefined)
    )
      throw AppError.validation(
        [],
        'A class channel follows its course: only its description and who can post can change.',
      );
    const myName = await this.name(me.userId);
    const lines: string[] = [];
    if (dto.title !== undefined && dto.title !== conv.title)
      lines.push(`${myName} renamed the group to “${dto.title}”`);
    if (dto.posting !== undefined && dto.posting !== conv.posting)
      lines.push(
        dto.posting === 'STAFF' ? `${myName} made it teachers-only` : `${myName} let everyone post`,
      );
    if (dto.open !== undefined && dto.open !== conv.open) {
      if (dto.open && !conv.courseId)
        throw AppError.validation([
          { path: 'open', code: 'invalid', message: 'Only a course group can be open.' },
        ]);
      lines.push(
        dto.open
          ? `${myName} opened the group to the class`
          : `${myName} made the group invite-only`,
      );
    }
    if (dto.archived !== undefined && dto.archived !== !!conv.archivedAt)
      lines.push(dto.archived ? `${myName} archived the group` : `${myName} reopened the group`);
    await this.prisma.$transaction(async (tx) => {
      await tx.conversation.update({
        where: { id },
        data: {
          title: dto.title,
          description: dto.description,
          posting: dto.posting,
          open: dto.open,
          archivedAt: dto.archived === undefined ? undefined : dto.archived ? new Date() : null,
        },
      });
      for (const l of lines) await this.systemLine(tx, id, l);
      await this.audit.record(
        {
          institutionId: me.institutionId,
          actorId: me.userId,
          action: 'conversation.updated',
          entityType: 'conversation',
          entityId: id,
          before: {
            title: conv.title,
            posting: conv.posting,
            open: conv.open,
            archived: !!conv.archivedAt,
          },
          after: dto,
          ip: meta.ip,
          traceId: meta.traceId,
        },
        tx,
      );
    });
    await this.notifyChanged(conv);
    return this.detail(me, id);
  }

  async prefs(me: Me, id: string, dto: Out<typeof MemberPrefsSchema>) {
    await this.access.open(me, id);
    await this.prisma.conversationMember.update({
      where: { conversationId_userId: { conversationId: id, userId: me.userId } },
      data: dto,
    });
    this.bus.publish([me.userId], { type: 'conversation', conversationId: id });
    return { ok: true };
  }

  async addMembers(me: Me, id: string, dto: Out<typeof AddMembersSchema>, meta: RequestMeta) {
    const ctx = await this.access.open(me, id);
    const { conv } = ctx;
    if (conv.kind !== 'GROUP') throw AppError.validation([], 'People can be added to groups only.');
    if (!(await this.access.rights(me, ctx)).manage)
      throw AppError.forbidden('You can’t add people to this group.');
    const ids = await this.allowedMembers(me, conv.courseId, dto.userIds);
    const users = await this.prisma.user.findMany({
      where: { id: { in: ids } },
      select: { id: true, fullName: true },
    });
    const myName = await this.name(me.userId);
    await this.prisma.$transaction(async (tx) => {
      for (const u of users) {
        await tx.conversationMember.upsert({
          where: { conversationId_userId: { conversationId: id, userId: u.id } },
          create: { conversationId: id, userId: u.id },
          update: { leftAt: null, hidden: false, joinedAt: new Date(), role: 'MEMBER' },
        });
      }
      const names = users.map((u) => u.fullName);
      await this.systemLine(
        tx,
        id,
        `${myName} added ${names.length > 3 ? `${names.slice(0, 3).join(', ')} and ${names.length - 3} more` : names.join(', ')}`,
      );
      await this.audit.record(
        {
          institutionId: me.institutionId,
          actorId: me.userId,
          action: 'conversation.members_added',
          entityType: 'conversation',
          entityId: id,
          after: { userIds: ids },
          ip: meta.ip,
          traceId: meta.traceId,
        },
        tx,
      );
    });
    await this.notifyChanged(conv);
    return this.detail(me, id);
  }

  async removeMember(me: Me, id: string, userId: string, meta: RequestMeta) {
    const ctx = await this.access.open(me, id);
    const { conv } = ctx;
    if (conv.kind !== 'GROUP')
      throw AppError.validation([], 'People can be removed from groups only.');
    if (userId === me.userId) return this.leave(me, id);
    if (!(await this.access.rights(me, ctx)).manage)
      throw AppError.forbidden('You can’t remove people from this group.');
    const seat = await this.prisma.conversationMember.findUnique({
      where: { conversationId_userId: { conversationId: id, userId } },
    });
    if (!seat || seat.leftAt) throw AppError.notFound('Member');
    if (seat.role === 'OWNER') throw AppError.forbidden('The group’s owner can’t be removed.');
    const [myName, theirName] = await Promise.all([this.name(me.userId), this.name(userId)]);
    await this.prisma.$transaction(async (tx) => {
      await tx.conversationMember.update({
        where: { conversationId_userId: { conversationId: id, userId } },
        data: { leftAt: new Date() },
      });
      await this.systemLine(tx, id, `${myName} removed ${theirName}`);
      await this.audit.record(
        {
          institutionId: me.institutionId,
          actorId: me.userId,
          action: 'conversation.member_removed',
          entityType: 'conversation',
          entityId: id,
          after: { userId },
          ip: meta.ip,
          traceId: meta.traceId,
        },
        tx,
      );
    });
    this.bus.publish([userId], { type: 'removed', conversationId: id });
    await this.notifyChanged(conv);
    return { ok: true };
  }

  async setRole(me: Me, id: string, userId: string, role: 'ADMIN' | 'MEMBER') {
    const ctx = await this.access.open(me, id);
    if (ctx.conv.kind !== 'GROUP') throw AppError.validation([], 'Only groups have admins.');
    if (!(await this.access.rights(me, ctx)).manage)
      throw AppError.forbidden('You can’t change roles here.');
    const seat = await this.prisma.conversationMember.findUnique({
      where: { conversationId_userId: { conversationId: id, userId } },
    });
    if (!seat || seat.leftAt) throw AppError.notFound('Member');
    if (seat.role === 'OWNER') throw AppError.forbidden('The owner stays the owner.');
    await this.prisma.conversationMember.update({
      where: { conversationId_userId: { conversationId: id, userId } },
      data: { role },
    });
    await this.notifyChanged(ctx.conv);
    return this.detail(me, id);
  }

  async leave(me: Me, id: string) {
    const ctx = await this.access.open(me, id);
    const { conv, seat } = ctx;
    if (conv.kind !== 'GROUP')
      throw AppError.validation([], 'You can leave groups only. Mute or hide this one instead.');
    const myName = await this.name(me.userId);
    await this.prisma.$transaction(async (tx) => {
      await tx.conversationMember.update({
        where: { conversationId_userId: { conversationId: id, userId: me.userId } },
        data: { leftAt: new Date(), role: 'MEMBER' },
      });
      await this.systemLine(tx, id, `${myName} left`);
      if (seat.role === 'OWNER') {
        // Hand the group on: an admin first, then a teacher, then whoever joined first.
        const rest = await tx.conversationMember.findMany({
          where: { conversationId: id, leftAt: null },
          include: { user: { select: { staffProfile: { select: { userId: true } } } } },
          orderBy: { joinedAt: 'asc' },
        });
        const next =
          rest.find((r) => r.role === 'ADMIN') ?? rest.find((r) => r.user.staffProfile) ?? rest[0];
        if (next)
          await tx.conversationMember.update({
            where: { conversationId_userId: { conversationId: id, userId: next.userId } },
            data: { role: 'OWNER' },
          });
        else await tx.conversation.update({ where: { id }, data: { archivedAt: new Date() } });
      }
    });
    this.bus.publish([me.userId], { type: 'removed', conversationId: id });
    await this.notifyChanged(conv);
    return { ok: true };
  }

  async setStudentDirectMessages(me: Me, courseId: string, allowed: boolean, meta: RequestMeta) {
    if (!(await this.access.isCourseStaff(me.userId, courseId))) throw AppError.notFound('Course');
    const before = await this.prisma.course.findUniqueOrThrow({
      where: { id: courseId },
      select: { studentDirectMessages: true },
    });
    await this.prisma.course.update({
      where: { id: courseId },
      data: { studentDirectMessages: allowed },
    });
    await this.audit.record({
      institutionId: me.institutionId,
      actorId: me.userId,
      action: 'course.student_direct_messages',
      entityType: 'course',
      entityId: courseId,
      before,
      after: { studentDirectMessages: allowed },
      ip: meta.ip,
      traceId: meta.traceId,
    });
    return { allowed };
  }

  /* ───────────── Messages ───────────── */

  async page(me: Me, id: string, before?: string): Promise<MessagePage> {
    await this.access.open(me, id);
    let cursor: { createdAt: Date; id: string } | null = null;
    if (before) {
      cursor = await this.prisma.message.findFirst({
        where: { id: before, conversationId: id },
        select: { createdAt: true, id: true },
      });
    }
    const rows = await this.prisma.message.findMany({
      where: {
        conversationId: id,
        ...(cursor
          ? {
              OR: [
                { createdAt: { lt: cursor.createdAt } },
                { createdAt: cursor.createdAt, id: { lt: cursor.id } },
              ],
            }
          : {}),
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: PAGE + 1,
      include: messageInclude,
    });
    const hasMore = rows.length > PAGE;
    return {
      messages: rows
        .slice(0, PAGE)
        .reverse()
        .map((m) => this.toItem(m, me.userId)),
      hasMore,
    };
  }

  async send(me: Me, id: string, dto: Out<typeof SendMessageSchema>): Promise<MessageItem> {
    const cacheKey = dto.clientId ? `${me.userId}:${dto.clientId}` : null;
    const cached = cacheKey ? this.sent.get(cacheKey) : undefined;
    if (cached) {
      const row = await this.prisma.message.findUnique({
        where: { id: cached.id },
        include: messageInclude,
      });
      if (row) return this.toItem(row, me.userId);
    }
    const ctx = await this.access.open(me, id);
    if (ctx.conv.kind === 'DIRECT' && me.student && !me.teacher)
      await this.settings.assertStudentFeature(me.institutionId, 'directMessages');
    const can = await this.access.rights(me, ctx);
    if (!can.post) {
      throw AppError.forbidden(
        ctx.conv.archivedAt
          ? 'This conversation is archived.'
          : ctx.conv.kind === 'DIRECT'
            ? 'You can no longer message this person.'
            : 'Only teachers can post here.',
      );
    }
    if (dto.replyToId) {
      const r = await this.prisma.message.count({
        where: { id: dto.replyToId, conversationId: id },
      });
      if (!r)
        throw AppError.validation([
          { path: 'replyToId', code: 'invalid', message: 'That message isn’t here.' },
        ]);
    }
    const ids = [...new Set(dto.attachmentIds)];
    if (ids.length) {
      const files = await this.prisma.storedFile.findMany({
        where: {
          id: { in: ids },
          purpose: 'MESSAGE',
          uploadedById: me.userId,
          messageAttachments: { none: {} },
        },
        select: { id: true },
      });
      if (files.length !== ids.length)
        throw AppError.validation([
          { path: 'attachmentIds', code: 'invalid', message: 'Attach the files again.' },
        ]);
    }
    const msg = await this.prisma.$transaction(async (tx) => {
      const m = await tx.message.create({
        data: {
          conversationId: id,
          senderId: me.userId,
          body: dto.body,
          replyToId: dto.replyToId,
          attachments: { create: ids.map((fileId, position) => ({ fileId, position })) },
        },
      });
      await tx.conversation.update({ where: { id }, data: { lastMessageAt: m.createdAt } });
      await tx.conversationMember.updateMany({
        where: { conversationId: id, hidden: true },
        data: { hidden: false },
      });
      await tx.conversationMember.update({
        where: { conversationId_userId: { conversationId: id, userId: me.userId } },
        data: { lastReadAt: m.createdAt },
      });
      return m;
    });
    if (cacheKey) {
      this.sent.set(cacheKey, { id: msg.id, at: Date.now() });
      if (this.sent.size > 5000) {
        const cut = Date.now() - 10 * 60_000;
        for (const [k, v] of this.sent) if (v.at < cut) this.sent.delete(k);
      }
    }
    await this.broadcast(ctx.conv, msg.id, 'message');
    // Writing in a conversation means you've read it: "Seen" updates for everyone else.
    this.bus.publish(await this.access.audience(ctx.conv), {
      type: 'read',
      conversationId: id,
      userId: me.userId,
      at: msg.createdAt.toISOString(),
    });
    const row = await this.prisma.message.findUniqueOrThrow({
      where: { id: msg.id },
      include: messageInclude,
    });
    return this.toItem(row, me.userId);
  }

  private async ownMessage(me: Me, messageId: string) {
    const m = await this.prisma.message.findUnique({ where: { id: messageId } });
    if (!m) throw AppError.notFound('Message');
    const ctx = await this.access.open(me, m.conversationId);
    return { m, ctx };
  }

  async edit(me: Me, messageId: string, dto: Out<typeof EditMessageSchema>) {
    const { m, ctx } = await this.ownMessage(me, messageId);
    if (m.senderId !== me.userId || m.system)
      throw AppError.forbidden('You can edit only your own messages.');
    if (m.deletedAt) throw AppError.notFound('Message');
    if (ctx.conv.archivedAt) throw AppError.forbidden('This conversation is archived.');
    if (Date.now() - m.createdAt.getTime() > MESSAGE_EDIT_MINUTES * 60_000)
      throw new AppError(
        ErrorCode.CONFLICT,
        `Messages can be edited for ${MESSAGE_EDIT_MINUTES} minutes.`,
      );
    await this.prisma.message.update({
      where: { id: messageId },
      data: { body: dto.body, editedAt: new Date() },
    });
    await this.broadcast(ctx.conv, messageId, 'message_updated');
    return { ok: true };
  }

  async remove(me: Me, messageId: string, meta: RequestMeta) {
    const { m, ctx } = await this.ownMessage(me, messageId);
    if (m.system) throw AppError.forbidden('System lines stay.');
    if (m.deletedAt) return { ok: true };
    const mine = m.senderId === me.userId;
    if (!mine && !(await this.access.rights(me, ctx)).moderate)
      throw AppError.forbidden('You can remove only your own messages.');
    await this.prisma.message.update({
      where: { id: messageId },
      data: { deletedAt: new Date(), deletedById: me.userId },
    });
    if (!mine)
      await this.audit.record({
        institutionId: me.institutionId,
        actorId: me.userId,
        action: 'message.removed_by_moderator',
        entityType: 'message',
        entityId: messageId,
        after: { conversationId: m.conversationId, senderId: m.senderId },
        ip: meta.ip,
        traceId: meta.traceId,
      });
    await this.broadcast(ctx.conv, messageId, 'message_updated');
    return { ok: true };
  }

  async react(me: Me, messageId: string, emoji: string) {
    const { m, ctx } = await this.ownMessage(me, messageId);
    if (m.deletedAt || m.system) throw AppError.notFound('Message');
    const key = { messageId_userId_emoji: { messageId, userId: me.userId, emoji } };
    const had = await this.prisma.messageReaction.findUnique({ where: key });
    if (had) await this.prisma.messageReaction.delete({ where: key });
    else
      await this.prisma.messageReaction.create({ data: { messageId, userId: me.userId, emoji } });
    await this.broadcast(ctx.conv, messageId, 'message_updated');
    return { ok: true };
  }

  async read(me: Me, id: string) {
    const { conv } = await this.access.open(me, id);
    const at = new Date();
    await this.prisma.conversationMember.update({
      where: { conversationId_userId: { conversationId: id, userId: me.userId } },
      data: { lastReadAt: at },
    });
    this.bus.publish(await this.access.audience(conv), {
      type: 'read',
      conversationId: id,
      userId: me.userId,
      at: at.toISOString(),
    });
    return { at: at.toISOString() };
  }

  async typing(me: Me, id: string) {
    const k = `${me.userId}:${id}`;
    const last = this.typingAt.get(k) ?? 0;
    if (Date.now() - last < 2000) return { ok: true };
    this.typingAt.set(k, Date.now());
    if (this.typingAt.size > 5000) this.typingAt.clear();
    const ctx = await this.access.open(me, id);
    if (!(await this.access.rights(me, ctx)).post) return { ok: true };
    this.bus.publish(
      await this.access.audience(ctx.conv),
      {
        type: 'typing',
        conversationId: id,
        user: { id: me.userId, name: await this.name(me.userId) },
      },
      me.userId,
    );
    return { ok: true };
  }
}
