import type { Inbox, Person } from '@ailab/contracts';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { Hash, MessageCircle, MessagesSquare, Plus, Users } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { surface, text } from '@/design/system';
import { useMe } from '@/lib/auth-context';
import { useMediaQuery } from '@/lib/use-media-query';
import { messageQueries } from '@/lib/messages';
import { cn } from '@/lib/utils';
import { ConversationMark } from './conversation-mark';
import { DetailsPanel } from './details-panel';
import { InboxPane } from './inbox-pane';
import { previewLine } from './messages-meta';
import { NewConversation } from './new-conversation';
import { ThreadPane } from './thread-pane';

/**
 * The messages workspace, one for students and teachers: the inbox on the left, the open
 * conversation in the middle, and its details on the right. On narrow screens it becomes one
 * column at a time: the inbox, then the conversation full width with a back arrow.
 */
export function MessagesView({ conversationId }: { conversationId: string | undefined }) {
  const me = useMe();
  const inbox = useQuery(messageQueries.inbox());
  const wide = useMediaQuery('(min-width: 1280px)');
  const desktop = useMediaQuery('(min-width: 1024px)');
  const [detailsOpen, setDetailsOpen] = useState(
    () => localStorage.getItem('ailab-msg-details') !== '0',
  );
  const [composing, setComposing] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    if (desktop) localStorage.setItem('ailab-msg-details', detailsOpen ? '1' : '0');
  }, [detailsOpen, desktop]);
  // On small screens the panel opens over the thread; start closed when switching chats.
  useEffect(() => {
    if (!desktop) setDetailsOpen(false);
  }, [conversationId, desktop]);

  const summary = inbox.data?.conversations.find((c) => c.id === conversationId);
  // A link to a conversation that isn't ours (any more): back to the inbox.
  useEffect(() => {
    if (conversationId && inbox.data && !summary && !inbox.isFetching)
      void navigate({ to: '/messages', replace: true });
  }, [conversationId, inbox.data, summary, inbox.isFetching, navigate]);

  const person: Person = {
    id: me.user.id,
    name: me.user.fullName,
    role: me.roles.some((r) => r.role === 'TEACHER') ? 'TEACHER' : 'STUDENT',
    tag: null,
  };
  const showDetails = !!summary && detailsOpen;

  return (
    <div
      className={cn(
        surface.cardSolid,
        'animate-enter relative grid h-[calc(100dvh-350px)] min-h-[360px] md:h-[calc(100dvh-270px)] overflow-hidden p-0 lg:h-[calc(100dvh-220px)] lg:min-h-[520px]',
        'lg:grid-cols-[320px_minmax(0,1fr)] xl:grid-cols-[340px_minmax(0,1fr)]',
        showDetails && wide && 'xl:grid-cols-[340px_minmax(0,1fr)_320px]',
      )}
    >
      <div
        className={cn(
          'min-h-0 border-line-soft bg-shell/40 lg:border-r',
          conversationId && 'hidden lg:block',
        )}
      >
        {inbox.data ? (
          <InboxPane
            inbox={inbox.data}
            me={me.user.id}
            activeId={conversationId}
            onCompose={() => setComposing(true)}
          />
        ) : (
          <InboxSkeleton />
        )}
      </div>

      <div className={cn('relative min-h-0 min-w-0', !conversationId && 'hidden lg:block')}>
        {summary ? (
          <ThreadPane
            key={summary.id}
            summary={summary}
            me={person}
            detailsOpen={showDetails}
            onToggleDetails={() => setDetailsOpen((v) => !v)}
          />
        ) : inbox.data ? (
          <Welcome
            inbox={inbox.data}
            me={me.user.id}
            name={me.user.fullName}
            onCompose={() => setComposing(true)}
          />
        ) : (
          <div className="p-8">
            <Skeleton className="h-full min-h-80 rounded-tile" />
          </div>
        )}
      </div>

      {showDetails &&
        (wide ? (
          <div className="min-h-0 border-l border-line-soft bg-shell/40">
            <DetailsPanel id={summary.id} me={me.user.id} onClose={() => setDetailsOpen(false)} />
          </div>
        ) : (
          // Narrower screens: the panel slides over the conversation.
          <div className="absolute inset-y-0 right-0 z-30 w-full max-w-[360px] border-l border-line-soft bg-surface">
            <DetailsPanel id={summary.id} me={me.user.id} onClose={() => setDetailsOpen(false)} />
          </div>
        ))}

      <NewConversation open={composing} onOpenChange={setComposing} />
    </div>
  );
}

function InboxSkeleton() {
  return (
    <div className="grid gap-3 p-5">
      <Skeleton className="h-7 w-24" />
      <Skeleton className="h-10 rounded-full" />
      <Skeleton className="h-10 rounded-full" />
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className="flex items-center gap-3">
          <Skeleton className="size-11 rounded-full" />
          <div className="grid flex-1 gap-1.5">
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-3 w-full" />
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * With no conversation open: a short welcome, where unread messages wait, the class channels
 * as tiles, and the ways to start something.
 */
function Welcome({
  inbox,
  me,
  name,
  onCompose,
}: {
  inbox: Inbox;
  me: string;
  name: string;
  onCompose: () => void;
}) {
  const waiting = inbox.conversations.filter((c) => c.unread > 0 && !c.muted).slice(0, 4);
  const classes = inbox.conversations.filter((c) => c.kind === 'CLASS').slice(0, 6);
  return (
    <div className="flex h-full flex-col overflow-y-auto px-8 py-10">
      <div className="stagger mx-auto grid w-full max-w-2xl gap-8">
        <div className="flex flex-col items-center text-center">
          <span className="relative grid size-16 place-items-center rounded-tile bg-accent-soft text-accent-deep">
            <MessagesSquare className="size-7" aria-hidden />
            {inbox.unread > 0 && (
              <span className="animate-pop-in absolute -right-2 -top-2 grid h-6 min-w-6 place-items-center rounded-full bg-accent px-1.5 text-xs font-semibold text-primary-foreground ring-4 ring-surface tabular">
                {inbox.unread}
              </span>
            )}
          </span>
          <h2 className={cn(text.title, 'mt-4')}>
            {inbox.unread
              ? `${inbox.unread} new ${inbox.unread === 1 ? 'message' : 'messages'}`
              : `You’re all caught up, ${name.split(' ')[0]}`}
          </h2>
          <p className={cn(text.caption, 'mt-1 max-w-md')}>
            Talk with your class in its channel, message a teacher or classmate privately, or start
            a group.
          </p>
          <Button className="mt-5" onClick={onCompose}>
            <Plus aria-hidden /> New conversation
          </Button>
        </div>

        {waiting.length > 0 && (
          <section>
            <h3 className={cn(text.overline, 'mb-2')}>Waiting for you</h3>
            <ul className="grid gap-2">
              {waiting.map((c) => (
                <li key={c.id}>
                  <Link
                    to="/messages/$conversationId"
                    params={{ conversationId: c.id }}
                    className={cn(surface.cardInteractive, 'flex items-center gap-3 p-3')}
                  >
                    <ConversationMark c={c} size="sm" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-md font-semibold">{c.title}</span>
                      <span className={cn(text.meta, 'block truncate')}>{previewLine(c, me)}</span>
                    </span>
                    <span className="grid h-6 min-w-6 place-items-center rounded-full bg-accent px-1.5 text-xs font-semibold text-primary-foreground tabular">
                      {c.unread}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        {classes.length > 0 && (
          <section>
            <h3 className={cn(text.overline, 'mb-2')}>Your class channels</h3>
            <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {classes.map((c) => (
                <li key={c.id}>
                  <Link
                    to="/messages/$conversationId"
                    params={{ conversationId: c.id }}
                    className={cn(surface.cardInteractive, 'flex h-full flex-col gap-3 p-4')}
                  >
                    <ConversationMark c={c} size="sm" />
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-semibold">
                        {c.course?.title ?? c.title}
                      </span>
                      <span className={cn(text.meta, 'flex items-center gap-1')}>
                        <Users className="size-3" aria-hidden /> {c.memberCount}
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className="grid gap-2 sm:grid-cols-3">
          {[
            { icon: Hash, t: 'Class channels', d: 'One per course. Everyone in it is here.' },
            { icon: MessageCircle, t: 'Private chats', d: 'Teachers and classmates, one to one.' },
            { icon: Users, t: 'Groups', d: 'Teachers start them; students join.' },
          ].map((x) => (
            <div key={x.t} className={cn(surface.well, 'p-4')}>
              <x.icon className="size-4 text-accent-deep" aria-hidden />
              <p className="mt-2 text-sm font-semibold">{x.t}</p>
              <p className={text.meta}>{x.d}</p>
            </div>
          ))}
        </section>
      </div>
    </div>
  );
}
