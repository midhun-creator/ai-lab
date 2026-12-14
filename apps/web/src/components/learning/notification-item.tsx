import type { NotificationItem } from '@ailab/contracts';
import {
  Library,
  BadgeCheck,
  Bell,
  BookPlus,
  CalendarClock,
  CalendarX2,
  FileCode2,
  Inbox,
  MessageSquareQuote,
  Megaphone,
  MessageSquareWarning,
  PenLine,
  Trophy,
  type LucideIcon,
} from 'lucide-react';
import type { Tint } from '@/design/system';
import { text } from '@/design/system';
import { formatRelative } from '@/lib/utils';
import { cn } from '@/lib/utils';
import { IconTile } from '@/components/ui/icon-tile';

const LOOK: Record<string, { icon: LucideIcon; tone: Tint }> = {
  deadline: { icon: CalendarClock, tone: 'sand' },
  correction: { icon: MessageSquareWarning, tone: 'clay' },
  marks: { icon: Trophy, tone: 'sage' },
  feedback: { icon: MessageSquareQuote, tone: 'lavender' },
  verified: { icon: BadgeCheck, tone: 'sage' },
  announcement: { icon: Megaphone, tone: 'blue' },
  attendance: { icon: CalendarX2, tone: 'clay' },
  assignment: { icon: PenLine, tone: 'sand' },
  resource: { icon: BookPlus, tone: 'lavender' },
  course: { icon: Library, tone: 'sage' },
  schedule: { icon: CalendarClock, tone: 'blue' },
  // For teachers: work handed in to them.
  submission: { icon: Inbox, tone: 'blue' },
  lab_code_submitted: { icon: FileCode2, tone: 'lavender' },
};

/** One notification row: icon by type, unread dot, relative time. */
export function NotificationRow({ n, compact }: { n: NotificationItem; compact?: boolean }) {
  const look = LOOK[n.type] ?? { icon: Bell, tone: 'accent' as Tint };
  return (
    <span className="flex items-start gap-3">
      <IconTile icon={look.icon} tone={look.tone} size="sm" />
      <span className="min-w-0 flex-1">
        <span
          className={cn(
            text.bodyStrong,
            'block',
            compact ? 'line-clamp-1' : '',
            !n.readAt ? 'text-ink' : 'text-ink-muted',
          )}
        >
          {n.title}
        </span>
        {n.body && (
          <span className={cn(text.caption, 'block', compact && 'line-clamp-1')}>{n.body}</span>
        )}
        <span className={cn(text.meta, 'mt-0.5 block')}>{formatRelative(n.createdAt)}</span>
      </span>
      {!n.readAt && (
        <span className="mt-2 size-2.5 shrink-0 rounded-full bg-accent" aria-label="Unread" />
      )}
    </span>
  );
}
