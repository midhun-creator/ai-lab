import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { Bell, MessageCircleMore, type LucideIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Tooltip } from '@/components/ui/tooltip';
import { NotificationRow } from '@/components/learning/notification-item';
import { PathLink } from '@/components/ui/path-link';
import { surface } from '@/design/system';
import { notificationsQuery, useMarkRead, useReadAll } from '@/lib/student';
import { cn } from '@/lib/utils';
import { CommandPalette } from './command-palette';
import { ConversationMark } from '@/components/messages/conversation-mark';
import { inboxTime, previewLine } from '@/components/messages/messages-meta';
import { useAuth, useMe } from '@/lib/auth-context';
import { messageQueries, useMessageStream } from '@/lib/messages';
import { Count } from '@/components/ui/count';

/** Round icon button that opens a popover (messages, notifications). */
function PopoverButton({
  label,
  icon: Icon,
  title,
  aside,
  children,
}: {
  label: string;
  icon: LucideIcon;
  title: string;
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Popover>
      <Tooltip label={label} side="bottom">
        <PopoverTrigger asChild>
          <Button
            variant="float"
            size="icon-lg"
            aria-label={label}
            className="data-[state=open]:bg-knob"
          >
            <Icon aria-hidden />
          </Button>
        </PopoverTrigger>
      </Tooltip>
      <PopoverContent align="end">
        <div className="flex items-baseline justify-between gap-4">
          <h2 className="text-2xl font-semibold">{title}</h2>
          {aside && <span className="text-md text-ink-muted">{aside}</span>}
        </div>
        {children}
      </PopoverContent>
    </Popover>
  );
}

function EmptyPopover({ icon: Icon, text }: { icon: LucideIcon; text: string }) {
  return (
    <div className={cn(surface.well, 'mt-4 flex flex-col items-center px-6 py-8 text-center')}>
      <span className="grid size-12 place-items-center rounded-full bg-accent-soft text-accent-deep">
        <Icon className="size-5" aria-hidden />
      </span>
      <p className="mt-3 max-w-[260px] text-md text-ink-muted">{text}</p>
    </div>
  );
}

export function HeaderActions({
  onSignOut,
  onReplayIntro,
}: {
  onSignOut: () => void;
  onReplayIntro: () => void;
}) {
  const { hasRole } = useAuth();
  // Admins have no conversations: messaging is between students and teachers.
  const learner = hasRole('STUDENT') || hasRole('TEACHER');
  return (
    <div className="relative flex w-full items-center gap-3 md:w-auto">
      <div className="flex min-w-0 flex-1 justify-end md:flex-none">
        <CommandPalette onSignOut={onSignOut} onReplayIntro={onReplayIntro} />
      </div>
      {learner && <MessagesButton />}
      <NotificationsButton />
    </div>
  );
}

/** The speech bubble: unread messages, the latest conversations, and a way into Messages. */
function MessagesButton() {
  const me = useMe();
  const q = useQuery(messageQueries.inbox());
  useMessageStream(me.user.id);
  const [open, setOpen] = useState(false);
  const unread = q.data?.unread ?? 0;
  const items = q.data?.conversations.filter((c) => !c.muted || c.unread === 0).slice(0, 5) ?? [];
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Tooltip label="Messages" side="bottom">
        <PopoverTrigger asChild>
          <Button
            variant="float"
            size="icon-lg"
            aria-label={unread ? `Messages, ${unread} unread` : 'Messages'}
            className="relative data-[state=open]:bg-knob"
          >
            <MessageCircleMore aria-hidden />
            {unread > 0 && (
              <span className="animate-pop-in absolute right-2.5 top-2.5 grid min-w-5 place-items-center rounded-full bg-accent px-1 text-xs font-semibold text-primary-foreground ring-2 ring-surface">
                {unread > 9 ? '9+' : <Count value={unread} countUp={false} />}
              </span>
            )}
          </Button>
        </PopoverTrigger>
      </Tooltip>
      <PopoverContent align="end" className="w-[400px] p-3">
        <div className="flex items-center justify-between px-2 pb-2 pt-1">
          <h2 className="text-2xl font-semibold">Messages</h2>
          {unread > 0 && <span className="text-md text-ink-muted">{unread} unread</span>}
        </div>
        {items.length ? (
          <ul>
            {items.map((c) => (
              <li key={c.id}>
                <Link
                  to="/messages/$conversationId"
                  params={{ conversationId: c.id }}
                  onClick={() => setOpen(false)}
                  className={cn(surface.row, 'flex items-center gap-3 p-2.5')}
                >
                  <ConversationMark c={c} size="sm" />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline gap-2">
                      <span
                        className={cn(
                          'truncate text-md',
                          c.unread ? 'font-semibold' : 'font-medium',
                        )}
                      >
                        {c.title}
                      </span>
                      <span className="ml-auto shrink-0 text-xs text-ink-muted">
                        {c.lastMessage ? inboxTime(c.lastMessage.at) : ''}
                      </span>
                    </span>
                    <span className="flex items-center gap-2">
                      <span
                        className={cn('truncate text-sm', c.unread ? 'text-ink' : 'text-ink-muted')}
                      >
                        {previewLine(c, me.user.id)}
                      </span>
                      {c.unread > 0 && (
                        <span className="ml-auto grid h-5 min-w-5 shrink-0 place-items-center rounded-full bg-accent px-1.5 text-xs font-semibold text-primary-foreground">
                          {c.unread}
                        </span>
                      )}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyPopover
            icon={MessageCircleMore}
            text="No messages yet. Your class channels, groups and private chats will show up here."
          />
        )}
        <Button asChild variant="soft" className="mt-2 w-full" onClick={() => setOpen(false)}>
          <Link to="/messages">Open Messages</Link>
        </Button>
      </PopoverContent>
    </Popover>
  );
}

/** The bell: unread count, the latest few, and a link to the full list. */
function NotificationsButton() {
  const q = useQuery(notificationsQuery);
  const read = useMarkRead();
  const readAll = useReadAll();
  const [open, setOpen] = useState(false);
  const unread = q.data?.unread ?? 0;
  const items = q.data?.items.slice(0, 5) ?? [];
  // The bell swings when the count goes up after the first load (a new notification).
  const seen = useRef<number | null>(null);
  const [swing, setSwing] = useState(0);
  useEffect(() => {
    if (!q.data) return;
    if (seen.current !== null && q.data.unread > seen.current) setSwing((n) => n + 1);
    seen.current = q.data.unread;
  }, [q.data]);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Tooltip label="Notifications" side="bottom">
        <PopoverTrigger asChild>
          <Button
            variant="float"
            size="icon-lg"
            aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}
            className="relative data-[state=open]:bg-knob"
          >
            <Bell key={swing} className={swing ? 'animate-bell-swing' : undefined} aria-hidden />
            {unread > 0 && (
              <span className="animate-pop-in absolute right-2.5 top-2.5 grid min-w-5 place-items-center rounded-full bg-danger px-1 text-xs font-semibold text-primary-foreground ring-2 ring-surface">
                {unread > 9 ? '9+' : <Count value={unread} countUp={false} />}
              </span>
            )}
          </Button>
        </PopoverTrigger>
      </Tooltip>
      <PopoverContent align="end" className="w-[400px] p-3">
        <div className="flex items-center justify-between px-2 pb-2 pt-1">
          <h2 className="text-2xl font-semibold">Notifications</h2>
          {unread > 0 && (
            <button
              type="button"
              onClick={() => readAll.mutate()}
              className="text-sm font-medium text-ink-muted hover:text-ink"
            >
              Mark all read
            </button>
          )}
        </div>
        {items.length ? (
          <ul>
            {items.map((n) => (
              <li key={n.id}>
                <PathLink
                  to={n.link ?? '/notifications'}
                  onClick={() => {
                    if (!n.readAt) read.mutate(n.id);
                    setOpen(false);
                  }}
                  className={cn(surface.row, 'block p-2.5')}
                >
                  <NotificationRow n={n} compact />
                </PathLink>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyPopover
            icon={Bell}
            text="You're all caught up. Deadlines, grades and reviews will show up here."
          />
        )}
        <Button asChild variant="soft" className="mt-2 w-full" onClick={() => setOpen(false)}>
          <Link to="/notifications">See all notifications</Link>
        </Button>
      </PopoverContent>
    </Popover>
  );
}
