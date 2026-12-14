import {
  type ConversationDetail,
  MESSAGE_EDIT_MINUTES,
  MESSAGE_REACTIONS,
  type MessageAttachment,
  type MessageItem,
} from '@ailab/contracts';
import { useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  Check,
  CheckCheck,
  CornerUpLeft,
  FileText,
  MoreHorizontal,
  Pencil,
  RotateCw,
  SmilePlus,
  Trash2,
} from 'lucide-react';
import { useState } from 'react';
import { PdfViewer } from '@/components/files/pdf-viewer';
import { UserAvatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Skeleton } from '@/components/ui/skeleton';
import { toast } from '@/components/ui/toast';
import { Tooltip } from '@/components/ui/tooltip';
import { surface, text, tintFor, tintSolid } from '@/design/system';
import { formatBytes, useFileUrl } from '@/lib/files';
import {
  dropMessage,
  messageFileUrl,
  useEditMessage,
  usePending,
  useReact,
  useRemoveMessage,
} from '@/lib/messages';
import { cn } from '@/lib/utils';
import { clockTime, dayLabel, sameDay, startsRun } from './messages-meta';

export interface ListProps {
  messages: MessageItem[];
  me: string;
  detail: ConversationDetail | undefined;
  /** Where the "New messages" line goes (the first unread message). */
  firstUnreadId: string | null;
  onReply: (m: MessageItem) => void;
  onRetry: (m: MessageItem) => void;
  /** A message to highlight briefly (jumped to from a reply quote). */
  flashId: string | null;
  onJump: (id: string) => void;
}

/**
 * The thread. Messages from one person within a few minutes form a run: one name, one face,
 * tighter spacing. Your own messages sit on the right in the primary ink; everyone else's
 * on solid cards with a thin spine in their colour, and teachers' with the accent spine and
 * a Teacher tag, so their voice stands out in a busy class channel.
 */
export function MessageList(p: ListProps) {
  const pending = usePending();
  const lastMine = [...p.messages]
    .reverse()
    .find((m) => m.sender?.id === p.me && !m.id.startsWith('temp-'));
  return (
    <ol className="grid gap-0.5" aria-label="Messages">
      {p.messages.map((m, i) => {
        const prev = p.messages[i - 1];
        const newDay = !prev || !sameDay(prev.createdAt, m.createdAt);
        const run = startsRun(prev, m);
        return (
          <li key={m.id} className="contents">
            {newDay && <DayMarker iso={m.createdAt} />}
            {p.firstUnreadId === m.id && <UnreadLine />}
            {m.system ? (
              <SystemLine m={m} />
            ) : (
              <Message
                {...p}
                m={m}
                run={run}
                state={pending.get(m.id) ?? null}
                receipt={
                  m.id === lastMine?.id ? <Receipt m={m} detail={p.detail} me={p.me} /> : null
                }
              />
            )}
          </li>
        );
      })}
    </ol>
  );
}

function DayMarker({ iso }: { iso: string }) {
  return (
    <div className="sticky top-2 z-10 flex justify-center py-3">
      <span className={cn(surface.pill, 'px-3.5 py-1 text-xs font-semibold text-ink-muted')}>
        {dayLabel(iso)}
      </span>
    </div>
  );
}

function UnreadLine() {
  return (
    <div className="flex items-center gap-3 py-2" role="separator" aria-label="New messages">
      <span className="h-px flex-1 bg-accent/40" />
      <span className="text-xs font-semibold uppercase tracking-[0.06em] text-accent-deep">
        New
      </span>
      <span className="h-px flex-1 bg-accent/40" />
    </div>
  );
}

function SystemLine({ m }: { m: MessageItem }) {
  return (
    <p
      id={`msg-${m.id}`}
      className={cn(text.meta, 'animate-message-in scroll-mt-14 py-2 text-center')}
    >
      {m.body} · {clockTime(m.createdAt)}
    </p>
  );
}

/** "Seen" under your latest message: by the other person, or by how many in a group. */
function Receipt({
  m,
  detail,
  me,
}: {
  m: MessageItem;
  detail: ConversationDetail | undefined;
  me: string;
}) {
  if (!detail) return null;
  const others = detail.members.filter((x) => x.person.id !== me);
  const seen = others.filter((x) => x.lastReadAt && x.lastReadAt >= m.createdAt);
  if (detail.summary.kind === 'DIRECT')
    return (
      <span className="flex items-center gap-1 text-xs text-ink-muted">
        {seen.length ? (
          <CheckCheck className="size-3.5 text-accent-deep" />
        ) : (
          <Check className="size-3.5" />
        )}
        {seen.length ? 'Seen' : 'Sent'}
      </span>
    );
  if (!seen.length) return <span className="text-xs text-ink-muted">Sent</span>;
  return (
    <Tooltip label={seen.map((s) => s.person.name).join(', ')}>
      <span className="flex items-center gap-1.5 text-xs text-ink-muted">
        <span className="flex -space-x-1.5">
          {seen.slice(0, 3).map((s) => (
            <span
              key={s.person.id}
              className={cn(
                'size-4 rounded-full ring-2 ring-surface',
                tintSolid[tintFor(s.person.name)],
              )}
            />
          ))}
        </span>
        Seen by {seen.length === others.length ? 'everyone' : seen.length}
      </span>
    </Tooltip>
  );
}

function Message({
  m,
  me,
  run,
  state,
  receipt,
  detail,
  onReply,
  onRetry,
  flashId,
  onJump,
}: ListProps & {
  m: MessageItem;
  run: boolean;
  state: 'sending' | 'failed' | null;
  receipt: React.ReactNode;
}) {
  const qc = useQueryClient();
  const mine = m.sender?.id === me;
  const teacher = m.sender?.role === 'TEACHER';
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(m.body);
  const edit = useEditMessage();
  const remove = useRemoveMessage();
  const react = useReact();
  const temp = m.id.startsWith('temp-');
  const canEdit =
    mine &&
    !m.deleted &&
    !temp &&
    Date.now() - Date.parse(m.createdAt) < MESSAGE_EDIT_MINUTES * 60_000 &&
    !!m.body;
  const canRemove = !m.deleted && !temp && (mine || !!detail?.can.moderate);
  const canAct = !m.deleted && !temp && !!detail;

  const saveEdit = () => {
    const body = draft.trim();
    if (!body || body === m.body) return setEditing(false);
    edit.mutate(
      { id: m.id, body },
      { onSuccess: () => setEditing(false), onError: (e) => toast.error((e as Error).message) },
    );
  };

  return (
    <div
      id={`msg-${m.id}`}
      data-mine={mine}
      className={cn(
        'animate-message-in group/msg relative flex gap-3',
        mine ? 'flex-row-reverse' : 'flex-row',
        run ? 'mt-3' : 'mt-0.5',
      )}
    >
      {/* Faces only on the first message of a run, and never for your own. */}
      <div className={cn('w-9 shrink-0', mine && 'hidden sm:block sm:w-0')}>
        {run && !mine && m.sender && <UserAvatar name={m.sender.name} className="size-9" />}
      </div>

      <div
        className={cn(
          'flex min-w-0 max-w-[min(640px,82%)] flex-col',
          mine ? 'items-end' : 'items-start',
        )}
      >
        {run && !mine && m.sender && (
          <div className="mb-1 flex flex-wrap items-baseline gap-x-2 px-1">
            <span className="text-sm font-semibold">{m.sender.name}</span>
            {teacher ? (
              <Badge tone="accent" className="px-2 py-0 text-xs leading-4">
                Teacher
              </Badge>
            ) : (
              m.sender.tag && <span className="text-xs text-ink-faint tabular">{m.sender.tag}</span>
            )}
            <span className="text-xs text-ink-faint tabular">{clockTime(m.createdAt)}</span>
          </div>
        )}

        <div
          className={cn(
            'relative w-fit max-w-full overflow-hidden rounded-tile text-base',
            mine
              ? 'bg-primary text-primary-foreground'
              : 'border border-line-soft bg-surface text-ink',
            m.deleted && 'border border-dashed border-line bg-transparent text-ink-muted',
            state === 'sending' && 'opacity-60',
            state === 'failed' && 'ring-2 ring-danger-soft',
            flashId === m.id && 'animate-flash',
          )}
        >
          {/* The sender's spine: their own colour, or the accent for teachers. */}
          {!mine && !m.deleted && (
            <span
              aria-hidden
              className={cn(
                'absolute inset-y-2 left-0 w-[3px] rounded-full',
                teacher ? 'bg-accent' : tintSolid[tintFor(m.sender?.name ?? '')],
              )}
            />
          )}
          {m.replyTo && !m.deleted && (
            <button
              type="button"
              onClick={() => onJump(m.replyTo!.id)}
              className={cn(
                'mx-2 mt-2 block max-w-full rounded-lg border-l-2 px-3 py-1.5 text-left text-sm',
                mine
                  ? 'border-primary-foreground/50 bg-primary-foreground/10'
                  : 'border-accent bg-shell/70',
              )}
            >
              <span className="block font-semibold">{m.replyTo.senderName ?? 'Message'}</span>
              <span className={cn('line-clamp-2', mine ? 'opacity-80' : 'text-ink-muted')}>
                {m.replyTo.preview}
              </span>
            </button>
          )}
          {m.attachments.length > 0 && <Attachments files={m.attachments} mine={mine} />}
          {m.deleted ? (
            <p className="px-4 py-2.5 text-md italic">Message removed</p>
          ) : editing ? (
            <div className="grid min-w-[260px] gap-2 p-2.5">
              <textarea
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    saveEdit();
                  }
                  if (e.key === 'Escape') setEditing(false);
                }}
                autoFocus
                rows={Math.min(6, draft.split('\n').length + 1)}
                className="w-full resize-none rounded-lg bg-surface px-3 py-2 text-base text-ink outline-none ring-[3px] ring-accent-soft"
              />
              <div className="flex justify-end gap-2">
                <Button
                  size="sm"
                  variant="ghost"
                  className={mine ? 'text-primary-foreground' : undefined}
                  onClick={() => setEditing(false)}
                >
                  Cancel
                </Button>
                <Button size="sm" variant="soft" onClick={saveEdit} disabled={edit.isPending}>
                  Save
                </Button>
              </div>
            </div>
          ) : (
            m.body && (
              <p
                className={cn(
                  'whitespace-pre-wrap break-words px-4 py-2.5 leading-relaxed',
                  !mine && 'pl-[18px]',
                )}
              >
                {linkify(m.body, mine)}
                {m.editedAt && (
                  <span className={cn('ml-1.5 text-xs', mine ? 'opacity-70' : 'text-ink-faint')}>
                    (edited)
                  </span>
                )}
              </p>
            )
          )}
        </div>

        {m.reactions.length > 0 && (
          <div className={cn('mt-1 flex flex-wrap gap-1', mine && 'justify-end')}>
            {m.reactions.map((r) => (
              <Tooltip key={r.emoji} label={r.names.join(', ')}>
                <button
                  type="button"
                  onClick={() => react.mutate({ id: m.id, emoji: r.emoji })}
                  aria-pressed={r.mine}
                  className={cn(
                    'animate-pop-in flex h-7 items-center gap-1 rounded-full border px-2 text-sm tabular transition-colors duration-[var(--dur-micro)]',
                    r.mine
                      ? 'border-accent bg-accent-soft text-accent-deep'
                      : 'border-line-soft bg-surface hover:bg-surface-hover',
                  )}
                >
                  <span aria-hidden>{r.emoji}</span>
                  {r.count}
                </button>
              </Tooltip>
            ))}
          </div>
        )}

        {(state || (mine && (receipt || run))) && (
          <div className="mt-1 flex items-center gap-2 px-1">
            {state === 'sending' && <span className="text-xs text-ink-muted">Sending…</span>}
            {state === 'failed' && (
              <span className="flex items-center gap-2 text-xs text-danger">
                <AlertCircle className="size-3.5" /> Not sent
                <button
                  type="button"
                  className="inline-flex items-center gap-1 font-semibold underline"
                  onClick={() => onRetry(m)}
                >
                  <RotateCw className="size-3" /> Retry
                </button>
                <button
                  type="button"
                  className="text-ink-muted underline"
                  onClick={() => dropMessage(qc, m.conversationId, m.id)}
                >
                  Discard
                </button>
              </span>
            )}
            {!state && mine && (
              <span className="text-xs text-ink-faint tabular">{clockTime(m.createdAt)}</span>
            )}
            {!state && receipt}
          </div>
        )}
      </div>

      {/* Actions dock: appears beside the message on hover or focus. */}
      {canAct && !editing && (
        <div
          className={cn(
            surface.pill,
            'pointer-events-none absolute -top-4 z-20 flex items-center gap-0.5 p-1 opacity-0 transition-opacity duration-[var(--dur-micro)] group-hover/msg:pointer-events-auto group-hover/msg:opacity-100 group-focus-within/msg:pointer-events-auto group-focus-within/msg:opacity-100',
            mine ? 'right-2' : 'left-14',
          )}
        >
          {MESSAGE_REACTIONS.slice(0, 3).map((e) => (
            <button
              key={e}
              type="button"
              aria-label={`React ${e}`}
              onClick={() => react.mutate({ id: m.id, emoji: e })}
              className="grid size-8 place-items-center rounded-full text-base transition-transform duration-[var(--dur-micro)] hover:scale-125 hover:bg-surface-hover"
            >
              {e}
            </button>
          ))}
          <Popover>
            <PopoverTrigger asChild>
              <button
                type="button"
                aria-label="More reactions"
                className="grid size-8 place-items-center rounded-full text-ink-muted hover:bg-surface-hover hover:text-ink"
              >
                <SmilePlus className="size-4" />
              </button>
            </PopoverTrigger>
            <PopoverContent align="center" side="top" className="w-auto p-1.5">
              <div className="flex gap-0.5">
                {MESSAGE_REACTIONS.map((e) => (
                  <button
                    key={e}
                    type="button"
                    aria-label={`React ${e}`}
                    onClick={() => react.mutate({ id: m.id, emoji: e })}
                    className="grid size-9 place-items-center rounded-full text-lg transition-transform duration-[var(--dur-micro)] hover:scale-125 hover:bg-surface-hover"
                  >
                    {e}
                  </button>
                ))}
              </div>
            </PopoverContent>
          </Popover>
          {detail?.can.post && (
            <button
              type="button"
              aria-label="Reply"
              onClick={() => onReply(m)}
              className="grid size-8 place-items-center rounded-full text-ink-muted hover:bg-surface-hover hover:text-ink"
            >
              <CornerUpLeft className="size-4" />
            </button>
          )}
          {(canEdit || canRemove) && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  aria-label="More"
                  className="grid size-8 place-items-center rounded-full text-ink-muted hover:bg-surface-hover hover:text-ink"
                >
                  <MoreHorizontal className="size-4" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align={mine ? 'end' : 'start'}>
                {canEdit && (
                  <DropdownMenuItem
                    onSelect={() => {
                      setDraft(m.body);
                      setEditing(true);
                    }}
                  >
                    <Pencil aria-hidden /> Edit
                  </DropdownMenuItem>
                )}
                {canRemove && (
                  <DropdownMenuItem
                    onSelect={() =>
                      remove.mutate(m.id, { onError: (e) => toast.error((e as Error).message) })
                    }
                  >
                    <Trash2 aria-hidden /> {mine ? 'Remove' : 'Remove for everyone'}
                  </DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      )}
    </div>
  );
}

/** Links in a message become clickable (web addresses only). */
function linkify(body: string, mine: boolean) {
  const parts = body.split(/(https?:\/\/[^\s<]+[^\s<.,;:!?)\]'"])/g);
  return parts.map((part, i) =>
    i % 2 ? (
      <a
        key={i}
        href={part}
        target="_blank"
        rel="noopener noreferrer"
        className={cn(
          'underline underline-offset-2',
          mine ? 'decoration-primary-foreground/50' : 'text-accent-deep',
        )}
      >
        {part}
      </a>
    ) : (
      part
    ),
  );
}

function Attachments({ files, mine }: { files: MessageAttachment[]; mine: boolean }) {
  const images = files.filter((f) => f.kind === 'image');
  const docs = files.filter((f) => f.kind === 'pdf');
  return (
    <div className="grid gap-1.5 p-1.5">
      {images.length > 0 && (
        <div className={cn('grid gap-1.5', images.length === 1 ? 'grid-cols-1' : 'grid-cols-2')}>
          {images.map((f) => (
            <ImageTile key={f.id} f={f} single={images.length === 1} />
          ))}
        </div>
      )}
      {docs.map((f) => (
        <PdfChip key={f.id} f={f} mine={mine} />
      ))}
    </div>
  );
}

function ImageTile({ f, single }: { f: MessageAttachment; single: boolean }) {
  const { url, loading, error } = useFileUrl(messageFileUrl(f.id));
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={cn(
          'block overflow-hidden rounded-lg bg-shell',
          single ? 'max-h-80 w-full max-w-sm' : 'aspect-square w-40',
        )}
        aria-label={`Open ${f.filename}`}
      >
        {loading ? (
          <Skeleton className={cn('size-full', single && 'h-48 w-72')} />
        ) : error || !url ? (
          <span className={cn(text.meta, 'grid h-32 place-items-center px-4')}>
            Couldn’t load {f.filename}
          </span>
        ) : (
          <img
            src={url}
            alt={f.filename}
            className="size-full object-cover transition-transform duration-[var(--dur-element)] hover:scale-[1.03]"
          />
        )}
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          title={f.filename}
          description={formatBytes(f.sizeBytes)}
          className="max-w-[min(960px,calc(100vw-32px))]"
        >
          {url && (
            <img
              src={url}
              alt={f.filename}
              className="max-h-[72vh] w-full rounded-tile object-contain"
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

function PdfChip({ f, mine }: { f: MessageAttachment; mine: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={cn(
          'flex min-w-[220px] items-center gap-3 rounded-lg px-3 py-2.5 text-left transition-colors duration-[var(--dur-micro)]',
          mine
            ? 'bg-primary-foreground/10 hover:bg-primary-foreground/15'
            : 'bg-shell/70 hover:bg-shell',
        )}
      >
        <span
          className={cn(
            'grid size-10 shrink-0 place-items-center rounded-lg',
            mine ? 'bg-primary-foreground/15' : 'bg-danger-soft text-danger',
          )}
        >
          <FileText className="size-5" />
        </span>
        <span className="min-w-0">
          <span className="block truncate text-md font-semibold">{f.filename}</span>
          <span className={cn('text-xs', mine ? 'opacity-70' : 'text-ink-muted')}>
            PDF · {formatBytes(f.sizeBytes)}
          </span>
        </span>
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent title={f.filename} className="max-w-[min(1000px,calc(100vw-32px))]">
          <PdfViewer file={f} src={messageFileUrl(f.id)} title={f.filename} height="medium" />
        </DialogContent>
      </Dialog>
    </>
  );
}
