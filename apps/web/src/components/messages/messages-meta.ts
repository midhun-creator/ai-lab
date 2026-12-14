import type { ConversationSummary, MessageItem } from '@ailab/contracts';

/** "09:42" today, "Yesterday", "Mon", "12 Dec" — for the inbox. */
export function inboxTime(iso: string, now = new Date()) {
  const d = new Date(iso);
  const days = Math.floor((startOfDay(now) - startOfDay(d)) / 864e5);
  if (days === 0) return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  if (days === 1) return 'Yesterday';
  if (days < 7) return d.toLocaleDateString([], { weekday: 'short' });
  return d.toLocaleDateString([], { day: 'numeric', month: 'short' });
}

/** Day marker in a thread: "Today", "Yesterday", "Monday 9 December". */
export function dayLabel(iso: string, now = new Date()) {
  const d = new Date(iso);
  const days = Math.floor((startOfDay(now) - startOfDay(d)) / 864e5);
  if (days === 0) return 'Today';
  if (days === 1) return 'Yesterday';
  return d.toLocaleDateString([], {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    ...(d.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}),
  });
}

export const clockTime = (iso: string) =>
  new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

function startOfDay(d: Date) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

export const sameDay = (a: string, b: string) =>
  new Date(a).toDateString() === new Date(b).toDateString();

/** Messages from one person within a few minutes read as one run. */
export function startsRun(prev: MessageItem | undefined, m: MessageItem) {
  if (!prev || prev.system || m.system) return true;
  if (prev.sender?.id !== m.sender?.id) return true;
  if (!sameDay(prev.createdAt, m.createdAt)) return true;
  return Date.parse(m.createdAt) - Date.parse(prev.createdAt) > 5 * 60_000;
}

export const KIND_LABEL: Record<ConversationSummary['kind'], string> = {
  DIRECT: 'Private',
  GROUP: 'Group',
  CLASS: 'Class channel',
};

export type InboxFilter = 'all' | 'unread' | 'DIRECT' | 'GROUP' | 'CLASS';

export function matchesFilter(c: ConversationSummary, f: InboxFilter, q: string) {
  if (f === 'unread' && !c.unread) return false;
  if (f !== 'all' && f !== 'unread' && c.kind !== f) return false;
  if (!q) return true;
  const s = q.toLowerCase();
  return (
    c.title.toLowerCase().includes(s) ||
    (c.course?.code.toLowerCase().includes(s) ?? false) ||
    (c.other?.tag?.toLowerCase().includes(s) ?? false)
  );
}

/** "You: …", "Aditya: …" or just the text, for the inbox. */
export function previewLine(c: ConversationSummary, me: string) {
  const l = c.lastMessage;
  if (!l) return c.kind === 'CLASS' ? 'Say hello to your class' : 'No messages yet';
  if (l.system || (c.kind === 'DIRECT' && l.senderId !== me)) return l.preview;
  if (l.senderId === me) return `You: ${l.preview}`;
  return `${l.senderName?.split(' ')[0] ?? 'Someone'}: ${l.preview}`;
}
