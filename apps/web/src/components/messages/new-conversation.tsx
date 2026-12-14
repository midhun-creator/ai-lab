import type { DirectoryPerson, MessageDirectory } from '@ailab/contracts';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { ArrowRight, Lock, Megaphone, Users } from 'lucide-react';
import { useMemo, useState } from 'react';
import { UserAvatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Dialog, DialogActions, DialogContent } from '@/components/ui/dialog';
import { Input, Textarea } from '@/components/ui/input';
import { Segmented } from '@/components/ui/segmented';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { toast } from '@/components/ui/toast';
import { surface, text } from '@/design/system';
import { messageQueries, useCreateGroup, useJoinGroup, useStartDirect } from '@/lib/messages';
import { cn } from '@/lib/utils';
import { ConversationMark } from './conversation-mark';
import { matchPerson, PersonChecklist, PersonText, SearchBox } from './people-picker';

type Tab = 'person' | 'group' | 'join';

/**
 * Starting something new: a private chat with anyone you're allowed to message, a new group
 * (teachers), or joining a group that's open to one of your classes.
 */
export function NewConversation({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const dir = useQuery({ ...messageQueries.directory(), enabled: open });
  const [tab, setTab] = useState<Tab>('person');
  const d = dir.data;
  const tabs: { value: Tab; label: string }[] = [
    { value: 'person', label: 'Private chat' },
    ...(d?.canCreateGroups ? [{ value: 'group' as const, label: 'New group' }] : []),
    { value: 'join', label: `Join a group${d?.groups.length ? ` · ${d.groups.length}` : ''}` },
  ];
  const close = () => onOpenChange(false);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title="New conversation" className="max-w-[560px]">
        <Segmented label="Kind" value={tab} onChange={setTab} options={tabs} />
        <div className="mt-4">
          {!d && dir.isError ? (
            <div className="grid justify-items-center gap-3 py-8 text-center">
              <p className={text.caption}>Couldn’t load the people you can message.</p>
              <Button variant="soft" size="sm" onClick={() => void dir.refetch()}>
                Try again
              </Button>
            </div>
          ) : !d ? (
            <div className="grid gap-2">
              <Skeleton className="h-11 rounded-field" />
              <Skeleton className="h-48 rounded-tile" />
            </div>
          ) : tab === 'person' ? (
            <PersonTab d={d} onDone={close} />
          ) : tab === 'group' ? (
            <GroupTab d={d} onDone={close} />
          ) : (
            <JoinTab d={d} onDone={close} />
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function useOpen() {
  const navigate = useNavigate();
  return (id: string) =>
    void navigate({ to: '/messages/$conversationId', params: { conversationId: id } });
}

function PersonTab({ d, onDone }: { d: MessageDirectory; onDone: () => void }) {
  const [q, setQ] = useState('');
  const start = useStartDirect();
  const open = useOpen();
  const people = d.people.filter((p) => matchPerson(p, q.trim()));
  const teachers = people.filter((p) => p.role === 'TEACHER');
  const students = people.filter((p) => p.role === 'STUDENT');
  const go = (p: DirectoryPerson) => {
    if (p.conversationId) {
      open(p.conversationId);
      return onDone();
    }
    start.mutate(p.id, {
      onSuccess: (r) => {
        open(r.id);
        onDone();
      },
      onError: (e) => toast.error((e as Error).message),
    });
  };
  return (
    <div className="grid gap-3">
      <SearchBox value={q} onChange={setQ} placeholder="Search by name or PRN" autoFocus />
      <div className="grid max-h-[50vh] gap-3 overflow-y-auto pr-1">
        {people.length === 0 && (
          <p className={cn(text.caption, 'py-8 text-center')}>
            {d.people.length ? 'No one matches.' : 'There’s no one you can message yet.'}
          </p>
        )}
        {[
          ['Teachers', teachers],
          [d.canCreateGroups ? 'Students' : 'Classmates', students],
        ].map(([label, list]) =>
          (list as DirectoryPerson[]).length ? (
            <section key={label as string}>
              <h3 className={cn(text.overline, 'mb-1 px-1')}>{label as string}</h3>
              <ul className="grid gap-0.5">
                {(list as DirectoryPerson[]).map((p) => (
                  <li key={p.id}>
                    <button
                      type="button"
                      disabled={start.isPending}
                      onClick={() => go(p)}
                      className={cn(
                        surface.row,
                        'group flex w-full items-center gap-3 p-2 text-left',
                      )}
                    >
                      <UserAvatar name={p.name} className="size-9 text-sm" />
                      <PersonText p={p} />
                      <span className="flex items-center gap-1 text-sm font-medium text-accent-deep opacity-0 transition-opacity duration-[var(--dur-micro)] group-hover:opacity-100 group-focus-visible:opacity-100">
                        {p.conversationId ? 'Open' : 'Message'} <ArrowRight className="size-4" />
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ) : null,
        )}
      </div>
    </div>
  );
}

function GroupTab({ d, onDone }: { d: MessageDirectory; onDone: () => void }) {
  const create = useCreateGroup();
  const open = useOpen();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [courseId, setCourseId] = useState<string>('');
  const [isOpen, setIsOpen] = useState(false);
  const [staffOnly, setStaffOnly] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const course = d.courses.find((c) => c.id === courseId) ?? null;
  const people = useMemo(
    () => (course ? d.people.filter((p) => p.courses.includes(course.code)) : d.people),
    [d.people, course],
  );
  const toggle = (id: string) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const submit = () =>
    create.mutate(
      {
        title: title.trim(),
        description: description.trim(),
        courseId: courseId || null,
        open: !!courseId && isOpen,
        posting: staffOnly ? 'STAFF' : 'EVERYONE',
        memberIds: [...selected].filter((id) => people.some((p) => p.id === id)),
      },
      {
        onSuccess: (r) => {
          open(r.id);
          onDone();
        },
        onError: (e) => toast.error((e as Error).message),
      },
    );
  return (
    <div className="grid gap-4">
      <div className="flex items-start gap-3">
        <ConversationMark
          c={{
            kind: 'GROUP',
            title: title || 'New group',
            course: null,
            faces: [...selected]
              .slice(0, 3)
              .map((id) => ({ id, name: d.people.find((p) => p.id === id)?.name ?? '' })),
            online: false,
            posting: 'EVERYONE',
            other: null,
          }}
          size="lg"
        />
        <div className="grid flex-1 gap-2">
          <Input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Group name, e.g. Project team B"
            maxLength={80}
            aria-label="Group name"
            autoFocus
          />
          <Textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="What is it for? (optional)"
            maxLength={500}
            rows={2}
            aria-label="Description"
          />
        </div>
      </div>
      <label className="grid gap-1.5">
        <span className={text.label}>Course</span>
        <select
          value={courseId}
          onChange={(e) => {
            setCourseId(e.target.value);
            setSelected(new Set());
          }}
          className="h-11 rounded-field border border-line bg-surface px-3 text-md text-ink outline-none focus-visible:border-accent focus-visible:ring-[3px] focus-visible:ring-accent-soft"
        >
          <option value="">Not tied to a course</option>
          {d.courses.map((c) => (
            <option key={c.id} value={c.id}>
              {c.code} · {c.title}
            </option>
          ))}
        </select>
      </label>
      <div className={cn(surface.well, 'grid gap-1 p-2')}>
        <Toggle
          icon={course ? Users : Lock}
          label="Open to the class"
          hint={
            course
              ? `Anyone in ${course.code} can find and join it`
              : 'Choose a course to let its students join'
          }
          checked={!!course && isOpen}
          disabled={!course}
          onChange={setIsOpen}
        />
        <Toggle
          icon={Megaphone}
          label="Only teachers can post"
          hint="Good for announcements"
          checked={staffOnly}
          onChange={setStaffOnly}
        />
      </div>
      <div>
        <p className={cn(text.label, 'mb-1.5')}>
          Add people{' '}
          {selected.size > 0 && <span className="text-ink-muted">· {selected.size} chosen</span>}
        </p>
        <PersonChecklist people={people} selected={selected} onToggle={toggle} height="max-h-52" />
      </div>
      <DialogActions>
        <Button onClick={submit} disabled={title.trim().length < 2 || create.isPending}>
          Create group
        </Button>
      </DialogActions>
    </div>
  );
}

function Toggle({
  icon: Icon,
  label,
  hint,
  checked,
  onChange,
  disabled,
}: {
  icon: typeof Users;
  label: string;
  hint: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <label
      className={cn(
        'flex items-center gap-3 rounded-lg px-2.5 py-2',
        disabled ? 'opacity-60' : 'cursor-pointer hover:bg-surface-hover',
      )}
    >
      <Icon className="size-4 text-ink-muted" aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="block text-md font-medium">{label}</span>
        <span className={text.meta}>{hint}</span>
      </span>
      <Switch checked={checked} onCheckedChange={onChange} disabled={disabled} />
    </label>
  );
}

function JoinTab({ d, onDone }: { d: MessageDirectory; onDone: () => void }) {
  const join = useJoinGroup();
  const open = useOpen();
  if (!d.groups.length)
    return (
      <p className={cn(text.caption, 'py-10 text-center')}>
        No open groups to join right now. When a teacher opens a group to your class, it shows up
        here.
      </p>
    );
  return (
    <ul className="grid max-h-[50vh] gap-2 overflow-y-auto pr-1">
      {d.groups.map((g) => (
        <li key={g.id} className={cn(surface.wellRow, 'flex items-center gap-3 p-3')}>
          <ConversationMark
            c={{
              kind: 'GROUP',
              title: g.title,
              course: g.course,
              faces: [],
              online: false,
              posting: 'EVERYONE',
              other: null,
            }}
          />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-md font-semibold">{g.title}</span>
            <span className={cn(text.meta, 'block truncate')}>
              {[
                g.course?.code,
                `${g.memberCount} ${g.memberCount === 1 ? 'member' : 'members'}`,
                g.description,
              ]
                .filter(Boolean)
                .join(' · ')}
            </span>
          </span>
          <Button
            size="sm"
            variant="soft"
            disabled={join.isPending}
            onClick={() =>
              join.mutate(g.id, {
                onSuccess: () => {
                  open(g.id);
                  onDone();
                },
                onError: (e) => toast.error((e as Error).message),
              })
            }
          >
            Join
          </Button>
        </li>
      ))}
    </ul>
  );
}
