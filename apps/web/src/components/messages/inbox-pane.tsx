import type { ConversationSummary, Inbox } from '@ailab/contracts';
import { Link } from '@tanstack/react-router';
import { BellOff, Lock, Pin, Plus, Search, Users } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Segmented } from '@/components/ui/segmented';
import { Tooltip } from '@/components/ui/tooltip';
import { surface, text } from '@/design/system';
import { cn } from '@/lib/utils';
import { ConversationMark } from './conversation-mark';
import { type InboxFilter, inboxTime, matchesFilter, previewLine } from './messages-meta';

const FILTERS: { value: InboxFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'DIRECT', label: 'Private' },
  { value: 'GROUP', label: 'Groups' },
  { value: 'CLASS', label: 'Classes' },
];

/**
 * The inbox: pinned first, then everything by latest activity. Unread conversations carry
 * a count and a bolder line; muted ones a quiet bell. A filter and a search narrow it.
 */
export function InboxPane({
  inbox,
  me,
  activeId,
  onCompose,
}: {
  inbox: Inbox;
  me: string;
  activeId: string | undefined;
  onCompose: () => void;
}) {
  const [filter, setFilter] = useState<InboxFilter>('all');
  const [q, setQ] = useState('');
  const [unreadOnly, setUnreadOnly] = useState(false);
  const list = useMemo(
    () =>
      inbox.conversations.filter(
        (c) => matchesFilter(c, filter, q.trim()) && (!unreadOnly || c.unread > 0),
      ),
    [inbox, filter, q, unreadOnly],
  );
  const pinned = list.filter((c) => c.pinned);
  const rest = list.filter((c) => !c.pinned);
  const unreadCount = inbox.conversations.filter((c) => c.unread > 0).length;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center gap-3 px-5 pb-3 pt-5">
        <div className="min-w-0 flex-1">
          <h2 className={text.heading}>Inbox</h2>
          <button
            type="button"
            onClick={() => setUnreadOnly((v) => !v)}
            aria-pressed={unreadOnly}
            className={cn(
              text.meta,
              'mt-0.5 rounded-full transition-colors duration-[var(--dur-micro)] hover:text-ink',
              unreadOnly && 'font-semibold text-accent-deep',
            )}
          >
            {unreadCount
              ? `${unreadCount} unread ${unreadCount === 1 ? 'conversation' : 'conversations'}${unreadOnly ? ' · showing' : ''}`
              : 'All caught up'}
          </button>
        </div>
        <Tooltip label="New message">
          <Button size="icon" onClick={onCompose} aria-label="New message">
            <Plus aria-hidden />
          </Button>
        </Tooltip>
      </div>

      <div className="grid gap-3 px-5 pb-3">
        <label className="relative block">
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-ink-faint"
            aria-hidden
          />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search people, groups, courses"
            aria-label="Search conversations"
            className="h-10 w-full rounded-full border border-line bg-surface pl-10 pr-4 text-md text-ink outline-none transition-[border-color,box-shadow] duration-[var(--dur-micro)] placeholder:text-ink-faint hover:border-line-strong focus-visible:border-accent focus-visible:ring-[3px] focus-visible:ring-accent-soft"
          />
        </label>
        <Segmented label="Show" value={filter} onChange={setFilter} options={FILTERS} />
      </div>

      <nav aria-label="Conversations" className="min-h-0 flex-1 overflow-y-auto px-3 pb-4">
        {list.length === 0 ? (
          <p className={cn(text.caption, 'px-3 py-10 text-center')}>
            {q || unreadOnly || filter !== 'all'
              ? 'Nothing matches.'
              : 'No conversations yet. Start one with the + button.'}
          </p>
        ) : (
          <>
            {pinned.length > 0 && (
              <Group label="Pinned">
                {pinned.map((c) => (
                  <Row key={c.id} c={c} me={me} active={c.id === activeId} />
                ))}
              </Group>
            )}
            <Group label={pinned.length ? 'Recent' : null}>
              {rest.map((c) => (
                <Row key={c.id} c={c} me={me} active={c.id === activeId} />
              ))}
            </Group>
          </>
        )}
      </nav>
    </div>
  );
}

function Group({ label, children }: { label: string | null; children: React.ReactNode }) {
  return (
    <section className="mt-1">
      {label && <h3 className={cn(text.overline, 'px-3 pb-1 pt-3')}>{label}</h3>}
      <ul className="grid grid-cols-[minmax(0,1fr)] gap-0.5">{children}</ul>
    </section>
  );
}

function Row({ c, me, active }: { c: ConversationSummary; me: string; active: boolean }) {
  const unread = c.unread > 0;
  return (
    <li>
      <Link
        to="/messages/$conversationId"
        params={{ conversationId: c.id }}
        aria-current={active ? 'page' : undefined}
        className={cn(
          surface.row,
          'group flex items-center gap-3 px-3 py-2.5 outline-none focus-visible:ring-[3px] focus-visible:ring-accent-soft',
          active && 'bg-surface-hover',
        )}
      >
        {/* The open conversation wears a short accent spine. */}
        <span
          aria-hidden
          className={cn(
            'absolute left-0 top-1/2 h-0 w-1 -translate-y-1/2 rounded-full bg-accent transition-[height] duration-[var(--dur-element)] ease-[var(--ease-out)]',
            active && 'h-7',
          )}
        />
        <ConversationMark c={c} />
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline gap-2">
            <span className={cn('truncate text-md', unread ? 'font-semibold' : 'font-medium')}>
              {c.title}
            </span>
            {c.kind === 'CLASS' && c.course && (
              <span className={cn(text.meta, 'shrink-0')}>{c.course.code}</span>
            )}
            {c.kind === 'GROUP' && !c.open && (
              <Lock className="size-3 shrink-0 text-ink-faint" aria-label="Invite-only" />
            )}
            {c.kind === 'GROUP' && c.open && (
              <Users className="size-3 shrink-0 text-ink-faint" aria-label="Open to the class" />
            )}
            <span
              className={cn(
                text.meta,
                'ml-auto shrink-0 tabular',
                unread && 'font-semibold text-accent-deep',
              )}
            >
              {c.lastMessage ? inboxTime(c.lastMessage.at) : ''}
            </span>
          </span>
          <span className="mt-0.5 flex items-center gap-2">
            <span className={cn('truncate text-sm', unread ? 'text-ink' : 'text-ink-muted')}>
              {previewLine(c, me)}
            </span>
            <span className="ml-auto flex shrink-0 items-center gap-1.5">
              {c.pinned && <Pin className="size-3.5 text-ink-faint" aria-label="Pinned" />}
              {c.muted && <BellOff className="size-3.5 text-ink-faint" aria-label="Muted" />}
              {unread && (
                <span
                  className={cn(
                    'animate-pop-in grid h-5 min-w-5 place-items-center rounded-full px-1.5 text-xs font-semibold tabular',
                    c.muted
                      ? 'bg-neutral-soft text-ink-muted'
                      : 'bg-accent text-primary-foreground',
                  )}
                  aria-label={`${c.unread} unread`}
                >
                  {c.unread > 99 ? '99+' : c.unread}
                </span>
              )}
            </span>
          </span>
        </span>
      </Link>
    </li>
  );
}
