import type { ConversationDetail, ConversationMemberItem } from '@ailab/contracts';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import {
  Archive,
  ArchiveRestore,
  Crown,
  FileText,
  Image as ImageIcon,
  LogOut,
  MessageCircle,
  MoreHorizontal,
  Shield,
  UserMinus,
  UserPlus,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { UserAvatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Dialog, DialogActions, DialogClose, DialogContent } from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input, Textarea } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { toast } from '@/components/ui/toast';
import { surface, text } from '@/design/system';
import { formatBytes } from '@/lib/files';
import {
  messageQueries,
  useLeaveGroup,
  usePrefs,
  useRemoveMember,
  useSetRole,
  useStartDirect,
  useStudentDms,
  useUpdateConversation,
} from '@/lib/messages';
import { cn } from '@/lib/utils';
import { ConversationMark, PresenceDot } from './conversation-mark';
import { KIND_LABEL, inboxTime } from './messages-meta';
import { PeoplePicker } from './people-picker';

const errorToast = (e: unknown) => toast.error((e as Error).message);

/**
 * The side panel of a conversation: what it is, who's in it (teachers first, with who's
 * online), the files shared in it, and the settings the viewer is allowed to change.
 */
export function DetailsPanel({ id, me, onClose }: { id: string; me: string; onClose: () => void }) {
  const q = useQuery(messageQueries.detail(id));
  return (
    <aside
      className="animate-panel-in flex h-full min-h-0 flex-col"
      aria-label="Conversation details"
    >
      <div className="flex items-center justify-between px-5 pb-2 pt-4">
        <h2 className={text.overline}>Details</h2>
        <Button variant="ghost" size="icon-sm" aria-label="Close details" onClick={onClose}>
          <X aria-hidden />
        </Button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-6">
        {q.data ? (
          <Body d={q.data} me={me} />
        ) : (
          <div className="grid gap-3 pt-4">
            <Skeleton className="mx-auto size-14 rounded-tile" />
            <Skeleton className="h-5 w-2/3 justify-self-center" />
            <Skeleton className="h-24 w-full rounded-tile" />
          </div>
        )}
      </div>
    </aside>
  );
}

function Body({ d, me }: { d: ConversationDetail; me: string }) {
  const s = d.summary;
  const prefs = usePrefs();
  const [editing, setEditing] = useState(false);
  const [adding, setAdding] = useState(false);
  const teachers = d.members.filter((m) => m.staff);
  const students = d.members.filter((m) => !m.staff);
  const images = d.files.filter((f) => f.kind === 'image').length;

  return (
    <div className="grid gap-6">
      <section className="flex flex-col items-center pt-2 text-center">
        <ConversationMark c={s} size="lg" />
        <h3 className={cn(text.heading, 'mt-3')}>{s.title}</h3>
        <p className={text.meta}>
          {KIND_LABEL[s.kind]}
          {s.kind !== 'DIRECT' &&
            ` · ${s.memberCount} ${s.memberCount === 1 ? 'member' : 'members'}`}
        </p>
        {s.kind === 'DIRECT' && s.other?.tag && (
          <p className={cn(text.meta, 'tabular')}>{s.other.tag}</p>
        )}
        {d.description && (
          <p className={cn(text.caption, 'mt-3 whitespace-pre-wrap')}>{d.description}</p>
        )}
        {s.kind === 'GROUP' && (
          <p className={cn(text.meta, 'mt-2')}>
            {d.createdBy ? `Started by ${d.createdBy} · ` : ''}
            {new Date(d.createdAt).toLocaleDateString([], {
              day: 'numeric',
              month: 'short',
              year: 'numeric',
            })}
          </p>
        )}
        {d.can.manage && (
          <Button variant="outline" size="sm" className="mt-3" onClick={() => setEditing(true)}>
            Edit {s.kind === 'CLASS' ? 'description' : 'group'}
          </Button>
        )}
      </section>

      {/* Quick personal preferences */}
      <section className={cn(surface.well, 'grid gap-1 p-2')}>
        <PrefRow
          label="Pin to top"
          checked={s.pinned}
          onChange={(v) => prefs.mutate({ id: s.id, body: { pinned: v } }, { onError: errorToast })}
        />
        <PrefRow
          label="Mute"
          hint="No unread count in the header"
          checked={s.muted}
          onChange={(v) => prefs.mutate({ id: s.id, body: { muted: v } }, { onError: errorToast })}
        />
      </section>

      {s.kind !== 'DIRECT' && (
        <section>
          <div className="mb-2 flex items-center justify-between">
            <h4 className={text.overline}>People</h4>
            {d.can.manage && s.kind === 'GROUP' && !s.archived && (
              <Button variant="ghost" size="sm" onClick={() => setAdding(true)}>
                <UserPlus aria-hidden /> Add
              </Button>
            )}
          </div>
          {teachers.length > 0 && <MemberGroup label="Teachers" members={teachers} d={d} me={me} />}
          {students.length > 0 && <MemberGroup label="Students" members={students} d={d} me={me} />}
        </section>
      )}

      <section>
        <h4 className={cn(text.overline, 'mb-2')}>
          Shared files {d.files.length > 0 && <span className="tabular">· {d.files.length}</span>}
        </h4>
        {d.files.length === 0 ? (
          <p className={text.meta}>PDFs and pictures shared here will collect in this list.</p>
        ) : (
          <ul className="grid gap-1">
            {d.files.slice(0, 12).map((f) => (
              <li key={`${f.messageId}-${f.id}`}>
                <button
                  type="button"
                  onClick={() => {
                    const el = document.getElementById(`msg-${f.messageId}`);
                    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
                    else
                      toast.success('That message is further up', {
                        description: 'Scroll up in the chat to load it.',
                      });
                  }}
                  className={cn(surface.row, 'flex w-full items-center gap-3 p-2 text-left')}
                >
                  <span
                    className={cn(
                      'grid size-9 shrink-0 place-items-center rounded-lg',
                      f.kind === 'pdf' ? 'bg-danger-soft text-danger' : 'bg-info-soft text-info',
                    )}
                  >
                    {f.kind === 'pdf' ? (
                      <FileText className="size-4" />
                    ) : (
                      <ImageIcon className="size-4" />
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold">{f.filename}</span>
                    <span className={text.meta}>
                      {formatBytes(f.sizeBytes)} · {f.senderName ?? 'Someone'} · {inboxTime(f.at)}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {images > 0 && d.files.length > 12 && (
          <p className={cn(text.meta, 'mt-2')}>Showing the latest 12.</p>
        )}
      </section>

      <Settings d={d} />

      {editing && <EditDialog d={d} onClose={() => setEditing(false)} />}
      {adding && (
        <PeoplePicker
          title="Add people"
          description={
            s.course
              ? `People from ${s.course.code} you can add.`
              : 'People you can add to this group.'
          }
          exclude={d.members.map((m) => m.person.id)}
          courseCode={s.course?.code ?? null}
          conversationId={s.id}
          onClose={() => setAdding(false)}
        />
      )}
    </div>
  );
}

function PrefRow({
  label,
  hint,
  checked,
  onChange,
  disabled,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <label className="flex cursor-pointer items-center gap-3 rounded-lg px-2.5 py-2 hover:bg-surface-hover">
      <span className="min-w-0 flex-1">
        <span className="block text-md font-medium">{label}</span>
        {hint && <span className={text.meta}>{hint}</span>}
      </span>
      <Switch checked={checked} onCheckedChange={onChange} disabled={disabled} />
    </label>
  );
}

function MemberGroup({
  label,
  members,
  d,
  me,
}: {
  label: string;
  members: ConversationMemberItem[];
  d: ConversationDetail;
  me: string;
}) {
  const [all, setAll] = useState(false);
  const shown = all ? members : members.slice(0, 8);
  const online = members.filter((m) => m.online).length;
  return (
    <div className="mb-3">
      <p className={cn(text.meta, 'mb-1 px-1')}>
        {label} · {members.length}
        {online > 0 && <span className="text-success"> · {online} online</span>}
      </p>
      <ul className="grid gap-0.5">
        {shown.map((m) => (
          <Member key={m.person.id} m={m} d={d} me={me} />
        ))}
      </ul>
      {members.length > 8 && (
        <button
          type="button"
          onClick={() => setAll((v) => !v)}
          className="mt-1 px-1 text-sm font-medium text-accent-deep"
        >
          {all ? 'Show fewer' : `Show all ${members.length}`}
        </button>
      )}
    </div>
  );
}

function Member({ m, d, me }: { m: ConversationMemberItem; d: ConversationDetail; me: string }) {
  const navigate = useNavigate();
  const start = useStartDirect();
  const remove = useRemoveMember();
  const setRole = useSetRole();
  const self = m.person.id === me;
  const s = d.summary;
  const manageable =
    d.can.manage && s.kind === 'GROUP' && !self && m.role !== 'OWNER' && !s.archived;
  const message = () =>
    start.mutate(m.person.id, {
      onSuccess: (r) =>
        void navigate({ to: '/messages/$conversationId', params: { conversationId: r.id } }),
      onError: errorToast,
    });
  return (
    <li className="group/member flex items-center gap-2.5 rounded-lg px-1.5 py-1.5 hover:bg-surface-hover">
      <span className="relative">
        <UserAvatar name={m.person.name} className="size-8 text-xs" />
        <PresenceDot online={m.online} className="size-3" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5">
          <span className="truncate text-sm font-semibold">
            {m.person.name}
            {self && <span className="font-normal text-ink-muted"> (you)</span>}
          </span>
          {s.kind === 'GROUP' && m.role === 'OWNER' && (
            <Crown className="size-3.5 shrink-0 text-warning" aria-label="Owner" />
          )}
          {s.kind === 'GROUP' && m.role === 'ADMIN' && (
            <Shield className="size-3.5 shrink-0 text-info" aria-label="Admin" />
          )}
        </span>
        <span className={cn(text.meta, 'block truncate tabular')}>
          {m.person.role === 'TEACHER' ? 'Teacher' : m.person.tag}
        </span>
      </span>
      {!self && s.kind !== 'DIRECT' && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={`Options for ${m.person.name}`}
              className="opacity-0 group-hover/member:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100"
            >
              <MoreHorizontal aria-hidden />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={message}>
              <MessageCircle aria-hidden /> Message privately
            </DropdownMenuItem>
            {manageable && (
              <DropdownMenuItem
                onSelect={() =>
                  setRole.mutate(
                    {
                      id: s.id,
                      userId: m.person.id,
                      role: m.role === 'ADMIN' ? 'MEMBER' : 'ADMIN',
                    },
                    { onError: errorToast },
                  )
                }
              >
                <Shield aria-hidden /> {m.role === 'ADMIN' ? 'Remove admin' : 'Make admin'}
              </DropdownMenuItem>
            )}
            {manageable && (
              <DropdownMenuItem
                onSelect={() =>
                  remove.mutate({ id: s.id, userId: m.person.id }, { onError: errorToast })
                }
              >
                <UserMinus aria-hidden /> Remove from group
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </li>
  );
}

function Settings({ d }: { d: ConversationDetail }) {
  const s = d.summary;
  const navigate = useNavigate();
  const update = useUpdateConversation();
  const leave = useLeaveGroup();
  const dms = useStudentDms();
  const [confirmLeave, setConfirmLeave] = useState(false);
  const set = (body: Parameters<typeof update.mutate>[0]['body']) =>
    update.mutate({ id: s.id, body }, { onError: errorToast });

  const staffSettings = d.can.manage && s.kind !== 'DIRECT';
  if (!staffSettings && !d.can.leave) return null;
  return (
    <section>
      <h4 className={cn(text.overline, 'mb-2')}>Settings</h4>
      {staffSettings && (
        <div className={cn(surface.well, 'grid gap-1 p-2')}>
          <PrefRow
            label="Only teachers can post"
            hint="Students can still read and react"
            checked={s.posting === 'STAFF'}
            disabled={s.archived}
            onChange={(v) => set({ posting: v ? 'STAFF' : 'EVERYONE' })}
          />
          {s.kind === 'GROUP' && s.course && (
            <PrefRow
              label="Open to the class"
              hint={`Anyone in ${s.course.code} can find and join`}
              checked={s.open}
              disabled={s.archived}
              onChange={(v) => set({ open: v })}
            />
          )}
          {s.kind === 'CLASS' && d.studentDirectMessages !== null && s.course && (
            <PrefRow
              label="Students can message each other"
              hint={`Private chats between ${s.course.code} students`}
              checked={d.studentDirectMessages}
              onChange={(allowed) =>
                dms.mutate(
                  { courseId: s.course!.id, allowed, conversationId: s.id },
                  { onError: errorToast },
                )
              }
            />
          )}
        </div>
      )}
      <div className="mt-3 grid gap-2">
        {staffSettings && s.kind === 'GROUP' && (
          <Button variant="outline" onClick={() => set({ archived: !s.archived })}>
            {s.archived ? <ArchiveRestore aria-hidden /> : <Archive aria-hidden />}
            {s.archived ? 'Reopen group' : 'Archive group'}
          </Button>
        )}
        {d.can.leave && (
          <Button variant="danger" onClick={() => setConfirmLeave(true)}>
            <LogOut aria-hidden /> Leave group
          </Button>
        )}
      </div>
      <Dialog open={confirmLeave} onOpenChange={setConfirmLeave}>
        <DialogContent
          title={`Leave ${s.title}?`}
          description={
            s.myRole === 'OWNER'
              ? 'You own this group. Another member will become its owner. You can be added back later.'
              : 'You’ll stop getting its messages. You can join again if it’s open, or be added back.'
          }
        >
          <DialogActions>
            <DialogClose asChild>
              <Button variant="ghost">Stay</Button>
            </DialogClose>
            <Button
              variant="danger"
              disabled={leave.isPending}
              onClick={() =>
                leave.mutate(s.id, {
                  onSuccess: () => {
                    setConfirmLeave(false);
                    void navigate({ to: '/messages' });
                  },
                  onError: errorToast,
                })
              }
            >
              Leave
            </Button>
          </DialogActions>
        </DialogContent>
      </Dialog>
    </section>
  );
}

function EditDialog({ d, onClose }: { d: ConversationDetail; onClose: () => void }) {
  const s = d.summary;
  const update = useUpdateConversation();
  const [title, setTitle] = useState(s.title);
  const [description, setDescription] = useState(d.description);
  const save = () =>
    update.mutate(
      {
        id: s.id,
        body: s.kind === 'CLASS' ? { description } : { title: title.trim(), description },
      },
      { onSuccess: onClose, onError: errorToast },
    );
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={s.kind === 'CLASS' ? 'Channel description' : 'Edit group'}>
        <div className="grid gap-4">
          {s.kind === 'GROUP' && (
            <label className="grid gap-1.5">
              <span className={text.label}>Name</span>
              <Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} />
            </label>
          )}
          <label className="grid gap-1.5">
            <span className={text.label}>Description</span>
            <Textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={500}
              rows={4}
            />
          </label>
        </div>
        <DialogActions>
          <DialogClose asChild>
            <Button variant="ghost">Cancel</Button>
          </DialogClose>
          <Button
            onClick={save}
            disabled={update.isPending || (s.kind === 'GROUP' && title.trim().length < 2)}
          >
            Save
          </Button>
        </DialogActions>
      </DialogContent>
    </Dialog>
  );
}
