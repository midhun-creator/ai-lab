import type {
  ConversationDetail,
  ConversationSummary,
  MessageItem,
  Person,
} from '@ailab/contracts';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import {
  ArrowDown,
  ArrowLeft,
  Bell,
  BellOff,
  PanelRightClose,
  PanelRightOpen,
  Pin,
  PinOff,
} from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { UserAvatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { toast } from '@/components/ui/toast';
import { Tooltip } from '@/components/ui/tooltip';
import { text } from '@/design/system';
import {
  messageQueries,
  type Outgoing,
  setViewing,
  useLiveState,
  useMarkConversationRead,
  usePrefs,
  useSendMessage,
  useTyping,
} from '@/lib/messages';
import { cn } from '@/lib/utils';
import { Composer } from './composer';
import { ConversationMark, PresenceDot } from './conversation-mark';
import { MessageList } from './message-list';

/** One conversation: its masthead, the thread, who's typing, and the composer. */
export function ThreadPane({
  summary,
  me,
  detailsOpen,
  onToggleDetails,
}: {
  summary: ConversationSummary;
  me: Person;
  detailsOpen: boolean;
  onToggleDetails: () => void;
}) {
  const id = summary.id;
  const thread = useInfiniteQuery(messageQueries.thread(id));
  const detail = useQuery(messageQueries.detail(id));
  const send = useSendMessage(id, me);
  const read = useMarkConversationRead();
  const typing = useTyping(id).filter((n) => n !== me.name);
  const [replyTo, setReplyTo] = useState<MessageItem | null>(null);
  const [flashId, setFlashId] = useState<string | null>(null);
  const [newBelow, setNewBelow] = useState(0);
  const scroller = useRef<HTMLDivElement>(null);
  const topSentinel = useRef<HTMLDivElement>(null);

  const messages = useMemo(
    () => (thread.data ? [...thread.data.pages].reverse().flatMap((p) => p.messages) : []),
    [thread.data],
  );

  // Where "New" goes: fixed when the conversation opens, so it doesn't jump while reading.
  const [firstUnreadId, setFirstUnreadId] = useState<string | null>(null);
  const placed = useRef(false);
  useEffect(() => {
    if (placed.current || !thread.data) return;
    placed.current = true;
    const others = messages.filter((m) => !m.system && m.sender?.id !== me.id);
    setFirstUnreadId(
      summary.unread > 0 ? (others[others.length - summary.unread]?.id ?? null) : null,
    );
  }, [thread.data, messages, summary.unread, me.id]);

  useEffect(() => {
    setViewing(id);
    return () => setViewing(null);
  }, [id]);

  /* ── Scrolling ── */
  const nearBottom = () => {
    const el = scroller.current;
    return !el || el.scrollHeight - el.scrollTop - el.clientHeight < 140;
  };
  const toBottom = useCallback((smooth = false) => {
    const el = scroller.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: smooth ? 'smooth' : 'auto' });
    setNewBelow(0);
  }, []);

  // While you're at the end, stay there as pictures load and messages grow.
  const content = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  useEffect(() => {
    const el = scroller.current;
    const inner = content.current;
    if (!el || !inner) return;
    const onScroll = () => {
      stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
      if (stick.current) setNewBelow(0);
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    const ro = new ResizeObserver(() => {
      if (stick.current && !loadingOlder.current) el.scrollTop = el.scrollHeight;
    });
    ro.observe(inner);
    return () => {
      el.removeEventListener('scroll', onScroll);
      ro.disconnect();
    };
    // Re-attach once the list has rendered.
  }, [thread.isPending]);

  // First paint: the first unread message (near the top, with what came before it), or the end.
  const opened = useRef(false);
  useLayoutEffect(() => {
    if (opened.current || !thread.data || !placed.current) return;
    opened.current = true;
    const target = firstUnreadId && document.getElementById(`msg-${firstUnreadId}`);
    if (target) {
      target.scrollIntoView({ block: 'start' });
      scroller.current!.scrollTop -= 48;
      stick.current = nearBottom();
    } else toBottom();
  }, [thread.data, firstUnreadId, toBottom]);

  // New messages at the end: follow them if already at the bottom, otherwise count them.
  const lastId = messages.at(-1)?.id;
  const prevLast = useRef<string | undefined>(undefined);
  const prevHeight = useRef(0);
  const loadingOlder = useRef(false);
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    if (loadingOlder.current) {
      // Older messages were added above: keep the view where it was.
      el.scrollTop += el.scrollHeight - prevHeight.current;
      loadingOlder.current = false;
    } else if (prevLast.current && lastId !== prevLast.current) {
      const last = messages.at(-1);
      const mine = last?.sender?.id === me.id;
      if (
        mine ||
        el.scrollHeight - el.scrollTop - el.clientHeight - el.lastElementChild!.clientHeight < 240
      )
        toBottom(true);
      else setNewBelow((n) => n + 1);
    }
    prevLast.current = lastId;
    prevHeight.current = el.scrollHeight;
  }, [messages, lastId, me.id, toBottom]);

  // Older pages load when the top comes into view.
  useEffect(() => {
    const el = topSentinel.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (
          e?.isIntersecting &&
          thread.hasNextPage &&
          !thread.isFetchingNextPage &&
          opened.current
        ) {
          loadingOlder.current = true;
          prevHeight.current = scroller.current?.scrollHeight ?? 0;
          void thread.fetchNextPage();
        }
      },
      { root: scroller.current, rootMargin: '200px 0px 0px 0px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [thread]);

  /* ── Read state ── */
  const lastOther = [...messages]
    .reverse()
    .find((m) => !m.system && m.sender?.id !== me.id && !m.id.startsWith('temp-'));
  const lastRead = useRef<string | null>(null);
  useEffect(() => {
    const mark = () => {
      if (document.hidden || !lastOther || lastRead.current === lastOther.id) return;
      if (!nearBottom() && lastRead.current !== null) return;
      lastRead.current = lastOther.id;
      read.mutate(id);
    };
    mark();
    const el = scroller.current;
    el?.addEventListener('scroll', mark, { passive: true });
    document.addEventListener('visibilitychange', mark);
    return () => {
      el?.removeEventListener('scroll', mark);
      document.removeEventListener('visibilitychange', mark);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, lastOther?.id]);

  const onSend = (out: Outgoing, clientId = crypto.randomUUID()) => {
    setReplyTo(null);
    send.mutate(
      { out, clientId },
      { onError: (e) => toast.error((e as Error).message || 'Message not sent') },
    );
  };
  const retry = (m: MessageItem) => {
    const clientId = m.id.replace(/^temp-/, '');
    send.mutate({ out: { body: m.body, replyTo: null, attachments: m.attachments }, clientId });
  };
  const jump = (target: string) => {
    const el = document.getElementById(`msg-${target}`);
    if (!el)
      return toast.success('That message is further up', {
        description: 'Scroll up to load older messages.',
      });
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setFlashId(target);
    window.setTimeout(() => setFlashId(null), 1500);
  };

  const d = detail.data;
  const blocked = summary.archived
    ? 'This conversation is archived.'
    : summary.kind === 'DIRECT'
      ? 'You can’t message this person any more. The history stays here.'
      : 'Only teachers can post here. You can still read and react.';

  return (
    <div className="flex h-full min-h-0 flex-col">
      <Masthead
        summary={summary}
        detail={d}
        detailsOpen={detailsOpen}
        onToggleDetails={onToggleDetails}
      />

      <div
        ref={scroller}
        className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-4 sm:px-6"
        aria-live="polite"
        aria-relevant="additions"
      >
        <div ref={topSentinel} className="h-px" />
        {thread.isFetchingNextPage && (
          <div className="grid justify-center py-3">
            <Skeleton className="h-6 w-40 rounded-full" />
          </div>
        )}
        {thread.data && !thread.hasNextPage && <ThreadStart summary={summary} detail={d} />}
        {thread.isPending ? (
          <ThreadSkeleton />
        ) : thread.isError ? (
          <p className={cn(text.caption, 'py-16 text-center')}>
            Couldn’t load messages. They’ll appear once the connection is back.
          </p>
        ) : (
          <div ref={content}>
            <MessageList
              messages={messages}
              me={me.id}
              detail={d}
              firstUnreadId={firstUnreadId}
              onReply={setReplyTo}
              onRetry={retry}
              flashId={flashId}
              onJump={jump}
            />
          </div>
        )}
      </div>

      <div className="relative px-3 pb-3 sm:px-4 sm:pb-4">
        {newBelow > 0 && (
          <button
            type="button"
            onClick={() => toBottom(true)}
            className="animate-pop-in absolute -top-12 left-1/2 z-20 flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground"
          >
            <ArrowDown className="size-4" /> {newBelow} new{' '}
            {newBelow === 1 ? 'message' : 'messages'}
          </button>
        )}
        <TypingLine names={typing} />
        <Composer
          key={id}
          conversationId={id}
          placeholder={
            summary.kind === 'DIRECT'
              ? `Message ${summary.title.split(' ')[0]}`
              : summary.kind === 'CLASS'
                ? `Message ${summary.course?.code ?? 'the class'}`
                : `Message ${summary.title}`
          }
          canPost={summary.canPost}
          blockedReason={blocked}
          replyTo={replyTo}
          onCancelReply={() => setReplyTo(null)}
          onSend={(out) => onSend(out)}
        />
      </div>
    </div>
  );
}

function Masthead({
  summary: s,
  detail,
  detailsOpen,
  onToggleDetails,
}: {
  summary: ConversationSummary;
  detail: ConversationDetail | undefined;
  detailsOpen: boolean;
  onToggleDetails: () => void;
}) {
  const prefs = usePrefs();
  const live = useLiveState();
  const online = detail?.members.filter((m) => m.online) ?? [];
  const faces = detail
    ? [...detail.members]
        .sort((a, b) => Number(b.online) - Number(a.online) || Number(b.staff) - Number(a.staff))
        .slice(0, 5)
    : [];
  const sub =
    s.kind === 'DIRECT'
      ? [s.other?.role === 'TEACHER' ? 'Teacher' : 'Student', s.other?.tag]
          .filter(Boolean)
          .join(' · ')
      : [
          s.kind === 'CLASS'
            ? `${s.course?.code} class channel`
            : s.course
              ? `Group in ${s.course.code}`
              : 'Group',
          `${s.memberCount} ${s.memberCount === 1 ? 'member' : 'members'}`,
          s.posting === 'STAFF' ? 'Teachers post' : null,
        ]
          .filter(Boolean)
          .join(' · ');
  return (
    <header className="flex items-center gap-3 border-b border-line-soft px-4 py-3.5 sm:px-6">
      <Button
        asChild
        variant="ghost"
        size="icon-sm"
        className="lg:hidden"
        aria-label="All conversations"
      >
        <Link to="/messages">
          <ArrowLeft aria-hidden />
        </Link>
      </Button>
      <button
        type="button"
        onClick={onToggleDetails}
        className="flex min-w-0 flex-1 items-center gap-3 rounded-tile text-left"
        aria-label="Conversation details"
      >
        <ConversationMark c={s} />
        <span className="min-w-0">
          <span className="flex items-center gap-2">
            <span className={cn(text.rowTitle, 'truncate')}>{s.title}</span>
            {s.archived && (
              <span className="rounded-full bg-neutral-soft px-2 text-xs font-medium text-ink-muted">
                Archived
              </span>
            )}
          </span>
          <span className={cn(text.meta, 'flex items-center gap-1.5 truncate')}>
            {s.kind === 'DIRECT' && s.online ? (
              <>
                <span className="size-2 rounded-full bg-success" /> Active now · {sub}
              </>
            ) : s.kind !== 'DIRECT' && online.length > 0 ? (
              <>
                {sub} · <span className="text-success">{online.length} online</span>
              </>
            ) : (
              sub
            )}
          </span>
        </span>
      </button>

      {s.kind !== 'DIRECT' && faces.length > 0 && !detailsOpen && (
        <div className="hidden items-center md:flex" aria-hidden>
          <div className="flex -space-x-2">
            {faces.map((f) => (
              <span key={f.person.id} className="relative">
                <UserAvatar name={f.person.name} className="size-8 text-xs ring-2 ring-surface" />
                <PresenceDot online={f.online} className="size-3" />
              </span>
            ))}
          </div>
          {s.memberCount > faces.length && (
            <span className={cn(text.meta, 'ml-2 tabular')}>+{s.memberCount - faces.length}</span>
          )}
        </div>
      )}

      {live !== 'live' && (
        <Tooltip
          label={
            live === 'offline'
              ? 'Reconnecting; new messages still arrive every few seconds'
              : 'Connecting'
          }
        >
          <span className="hidden items-center gap-1.5 rounded-full bg-warning-soft px-2.5 py-1 text-xs font-medium text-warning sm:flex">
            <span className="size-1.5 animate-pulse rounded-full bg-warning" />{' '}
            {live === 'offline' ? 'Reconnecting' : 'Connecting'}
          </span>
        </Tooltip>
      )}

      <div className="flex items-center gap-0.5">
        <Tooltip label={s.pinned ? 'Unpin' : 'Pin to top'}>
          <Button
            variant="ghost"
            size="icon-sm"
            className="hidden sm:inline-flex"
            aria-pressed={s.pinned}
            aria-label={s.pinned ? 'Unpin' : 'Pin'}
            onClick={() => prefs.mutate({ id: s.id, body: { pinned: !s.pinned } })}
          >
            {s.pinned ? <PinOff aria-hidden /> : <Pin aria-hidden />}
          </Button>
        </Tooltip>
        <Tooltip label={s.muted ? 'Unmute' : 'Mute'}>
          <Button
            variant="ghost"
            size="icon-sm"
            className="hidden sm:inline-flex"
            aria-pressed={s.muted}
            aria-label={s.muted ? 'Unmute' : 'Mute'}
            onClick={() => prefs.mutate({ id: s.id, body: { muted: !s.muted } })}
          >
            {s.muted ? <Bell aria-hidden /> : <BellOff aria-hidden />}
          </Button>
        </Tooltip>
        <Tooltip label={detailsOpen ? 'Hide details' : 'Details'}>
          <Button
            variant={detailsOpen ? 'soft' : 'ghost'}
            size="icon-sm"
            aria-pressed={detailsOpen}
            aria-label="Details"
            onClick={onToggleDetails}
          >
            {detailsOpen ? <PanelRightClose aria-hidden /> : <PanelRightOpen aria-hidden />}
          </Button>
        </Tooltip>
      </div>
    </header>
  );
}

/** The top of a conversation: what it is, and who started it. */
function ThreadStart({
  summary: s,
  detail,
}: {
  summary: ConversationSummary;
  detail: ConversationDetail | undefined;
}) {
  return (
    <div className="animate-enter flex flex-col items-center px-6 pb-4 pt-10 text-center">
      <ConversationMark c={s} size="lg" />
      <h3 className={cn(text.heading, 'mt-4')}>{s.title}</h3>
      <p className={cn(text.caption, 'mt-1 max-w-md')}>
        {s.kind === 'DIRECT'
          ? `This is the start of your private chat with ${s.title}. Only the two of you can see it.`
          : s.kind === 'CLASS'
            ? `Everyone in ${s.course?.code ?? 'this course'} is here: its teachers and students. New students join automatically.`
            : detail?.description || `${detail?.createdBy ?? 'A teacher'} started this group.`}
      </p>
    </div>
  );
}

function TypingLine({ names }: { names: string[] }) {
  if (!names.length) return <div className="h-1" />;
  const who =
    names.length === 1
      ? names[0]!.split(' ')[0]
      : names.length === 2
        ? `${names[0]!.split(' ')[0]} and ${names[1]!.split(' ')[0]}`
        : `${names.length} people`;
  return (
    <div
      className="animate-swap flex items-center gap-2 px-3 pb-1.5 text-xs text-ink-muted"
      aria-live="polite"
    >
      <span className="flex gap-0.5" aria-hidden>
        {[0, 1, 2].map((i) => (
          <span
            key={i}
            className="animate-typing-dot size-1.5 rounded-full bg-ink-muted"
            style={{ animationDelay: `${i * 160}ms` }}
          />
        ))}
      </span>
      {who} {names.length === 1 ? 'is' : 'are'} typing
    </div>
  );
}

function ThreadSkeleton() {
  return (
    <div className="grid gap-4 pt-6">
      {[60, 40, 72, 30, 55].map((w, i) => (
        <div key={i} className={cn('flex gap-3', i % 3 === 2 && 'flex-row-reverse')}>
          {i % 3 !== 2 && <Skeleton className="size-9 rounded-full" />}
          <Skeleton className="h-12 rounded-tile" style={{ width: `${w}%` }} />
        </div>
      ))}
    </div>
  );
}
