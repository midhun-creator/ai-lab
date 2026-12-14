import { z } from 'zod';
import { Id } from './common.js';

/*
 * Messages: private chats, teacher-made groups and one channel per course. The same API and
 * the same screens serve students and teachers; what each person may do comes back with the
 * data (`canPost`, `canManage`, …), so the client never decides permissions on its own.
 */

export type ConversationKind = 'DIRECT' | 'GROUP' | 'CLASS';
export type ConversationRole = 'OWNER' | 'ADMIN' | 'MEMBER';
export type PostingPolicy = 'EVERYONE' | 'STAFF';
export type PersonRole = 'TEACHER' | 'STUDENT';

/** Reactions offered on a message. A short fixed set keeps them meaningful in class. */
export const MESSAGE_REACTIONS = ['👍', '❤️', '😂', '🎉', '🤔', '✅'] as const;
export type MessageReactionEmoji = (typeof MESSAGE_REACTIONS)[number];

/** A message can be edited by its sender for this long. */
export const MESSAGE_EDIT_MINUTES = 15;
export const MAX_MESSAGE_LENGTH = 4000;
export const MAX_MESSAGE_ATTACHMENTS = 6;
/** Attachments: PDFs and pictures up to this size. */
export const MAX_MESSAGE_FILE_BYTES = 10 * 1024 * 1024;
export const MESSAGE_FILE_TYPES = [
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
] as const;
export type MessageFileType = (typeof MESSAGE_FILE_TYPES)[number];

export interface Person {
  id: string;
  name: string;
  role: PersonRole;
  /** Register number for students, designation for teachers. */
  tag: string | null;
}

export interface ConversationCourse {
  id: string;
  code: string;
  title: string;
  tint: string;
}

export interface MessageAttachment {
  id: string;
  filename: string;
  sizeBytes: number;
  contentType: string;
  kind: 'image' | 'pdf';
}

export interface LastMessage {
  id: string;
  preview: string;
  senderId: string | null;
  senderName: string | null;
  at: string;
  system: boolean;
}

export interface ConversationSummary {
  id: string;
  kind: ConversationKind;
  /** The other person's name, the course for a channel, or the group's name. */
  title: string;
  course: ConversationCourse | null;
  /** The other person, for a private chat. */
  other: Person | null;
  /** Up to four members (not you), for stacked faces on groups. */
  faces: { id: string; name: string }[];
  memberCount: number;
  lastMessage: LastMessage | null;
  unread: number;
  pinned: boolean;
  muted: boolean;
  open: boolean;
  posting: PostingPolicy;
  myRole: ConversationRole;
  canPost: boolean;
  archived: boolean;
  /** Private chat: the other person has the app open right now. */
  online: boolean;
  /** Last activity, for sorting. */
  activeAt: string;
}

export interface Inbox {
  conversations: ConversationSummary[];
  /** Unread messages across conversations that aren't muted. */
  unread: number;
}

export interface MessageItem {
  id: string;
  conversationId: string;
  sender: Person | null;
  body: string;
  system: boolean;
  createdAt: string;
  editedAt: string | null;
  deleted: boolean;
  replyTo: { id: string; senderName: string | null; preview: string; deleted: boolean } | null;
  attachments: MessageAttachment[];
  reactions: { emoji: string; count: number; mine: boolean; names: string[] }[];
}

export interface MessagePage {
  messages: MessageItem[];
  /** Older messages exist before the first one returned. */
  hasMore: boolean;
}

export interface ConversationMemberItem {
  person: Person;
  role: ConversationRole;
  /** Teachers of the course, shown apart in a channel. */
  staff: boolean;
  lastReadAt: string | null;
  online: boolean;
}

export interface SharedFile extends MessageAttachment {
  messageId: string;
  at: string;
  senderName: string | null;
}

export interface ConversationDetail {
  summary: ConversationSummary;
  description: string;
  createdBy: string | null;
  createdAt: string;
  members: ConversationMemberItem[];
  files: SharedFile[];
  can: {
    post: boolean;
    /** Rename, change who can post, open or close, add and remove people. */
    manage: boolean;
    /** Remove other people's messages. */
    moderate: boolean;
    leave: boolean;
  };
  /** Teachers of a course may switch classmates' private chats on and off. */
  studentDirectMessages: boolean | null;
}

export interface DirectoryPerson extends Person {
  /** Courses you share with them. */
  courses: string[];
  /** Your private chat with them, if one already exists. */
  conversationId: string | null;
}

export interface JoinableGroup {
  id: string;
  title: string;
  description: string;
  course: ConversationCourse | null;
  memberCount: number;
}

/** Everyone you may start a private chat with, the courses you can make groups in, and open groups. */
export interface MessageDirectory {
  people: DirectoryPerson[];
  courses: (ConversationCourse & { staff: boolean })[];
  groups: JoinableGroup[];
  canCreateGroups: boolean;
}

/* ───────────── Requests ───────────── */

export const SendMessageSchema = z
  .object({
    body: z
      .string()
      .trim()
      .max(MAX_MESSAGE_LENGTH, 'Messages can be up to 4000 characters.')
      .default(''),
    replyToId: Id.nullable().default(null),
    attachmentIds: z.array(Id).max(MAX_MESSAGE_ATTACHMENTS).default([]),
    /** Client-made id so a resend after a dropped connection doesn't post twice. */
    clientId: z.string().min(8).max(64).optional(),
  })
  .refine((m) => m.body.length > 0 || m.attachmentIds.length > 0, {
    path: ['body'],
    message: 'Write a message or attach a file.',
  });
export type SendMessageRequest = z.input<typeof SendMessageSchema>;

export const EditMessageSchema = z.object({
  body: z.string().trim().min(1, 'A message can’t be empty.').max(MAX_MESSAGE_LENGTH),
});

export const ReactSchema = z.object({ emoji: z.enum(MESSAGE_REACTIONS) });

export const StartDirectSchema = z.object({ userId: Id });

export const CreateGroupSchema = z.object({
  title: z.string().trim().min(2, 'Give the group a name.').max(80),
  description: z.string().trim().max(500).default(''),
  courseId: Id.nullable().default(null),
  open: z.boolean().default(false),
  posting: z.enum(['EVERYONE', 'STAFF']).default('EVERYONE'),
  memberIds: z.array(Id).max(300).default([]),
});
export type CreateGroupRequest = z.input<typeof CreateGroupSchema>;

export const UpdateConversationSchema = z
  .object({
    title: z.string().trim().min(2).max(80),
    description: z.string().trim().max(500),
    open: z.boolean(),
    posting: z.enum(['EVERYONE', 'STAFF']),
    archived: z.boolean(),
  })
  .partial();
export type UpdateConversationRequest = z.input<typeof UpdateConversationSchema>;

export const MemberPrefsSchema = z
  .object({ pinned: z.boolean(), muted: z.boolean(), hidden: z.boolean() })
  .partial();

export const AddMembersSchema = z.object({ userIds: z.array(Id).min(1).max(300) });

export const MemberRoleSchema = z.object({ role: z.enum(['ADMIN', 'MEMBER']) });

export const StudentDirectMessagesSchema = z.object({ allowed: z.boolean() });

/* ───────────── Live updates (GET /v1/messages/stream) ───────────── */

export type MessageStreamEvent =
  | { type: 'ready' }
  | { type: 'message'; message: MessageItem }
  | { type: 'message_updated'; message: MessageItem }
  | { type: 'read'; conversationId: string; userId: string; at: string }
  | { type: 'typing'; conversationId: string; user: { id: string; name: string } }
  /** Settings, members or your seat changed: fetch the conversation again. */
  | { type: 'conversation'; conversationId: string }
  /** You were removed, or the conversation is no longer yours to see. */
  | { type: 'removed'; conversationId: string };
