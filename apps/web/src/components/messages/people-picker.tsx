import type { DirectoryPerson } from '@ailab/contracts';
import { useQuery } from '@tanstack/react-query';
import { Check, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { UserAvatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Dialog, DialogActions, DialogClose, DialogContent } from '@/components/ui/dialog';
import { toast } from '@/components/ui/toast';
import { text } from '@/design/system';
import { messageQueries, useAddMembers } from '@/lib/messages';
import { cn } from '@/lib/utils';

/** Filters people by name, PRN or designation. */
export function matchPerson(p: DirectoryPerson, q: string) {
  if (!q) return true;
  const s = q.toLowerCase();
  return p.name.toLowerCase().includes(s) || (p.tag?.toLowerCase().includes(s) ?? false);
}

/** A searchable list of people with tick boxes. */
export function PersonChecklist({
  people,
  selected,
  onToggle,
  height = 'max-h-72',
}: {
  people: DirectoryPerson[];
  selected: Set<string>;
  onToggle: (id: string) => void;
  height?: string;
}) {
  const [q, setQ] = useState('');
  const list = people.filter((p) => matchPerson(p, q.trim()));
  return (
    <div className="grid gap-2">
      <SearchBox value={q} onChange={setQ} placeholder="Search by name or PRN" />
      <ul className={cn('grid gap-0.5 overflow-y-auto pr-1', height)}>
        {list.length === 0 && (
          <li className={cn(text.meta, 'py-6 text-center')}>No one matches.</li>
        )}
        {list.map((p) => {
          const on = selected.has(p.id);
          return (
            <li key={p.id}>
              <button
                type="button"
                role="checkbox"
                aria-checked={on}
                onClick={() => onToggle(p.id)}
                className={cn(
                  'flex w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left transition-colors duration-[var(--dur-micro)] hover:bg-surface-hover',
                  on && 'bg-accent-soft hover:bg-accent-soft',
                )}
              >
                <UserAvatar name={p.name} className="size-8 text-xs" />
                <PersonText p={p} />
                <span
                  className={cn(
                    'grid size-5 shrink-0 place-items-center rounded-md border transition-colors duration-[var(--dur-micro)]',
                    on ? 'border-accent bg-accent text-primary-foreground' : 'border-line',
                  )}
                >
                  {on && <Check className="size-3.5" strokeWidth={3} />}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function PersonText({ p }: { p: DirectoryPerson }) {
  return (
    <span className="min-w-0 flex-1">
      <span className="flex items-center gap-2">
        <span className="truncate text-md font-medium">{p.name}</span>
        {p.role === 'TEACHER' && (
          <span className="rounded-full bg-accent-soft px-2 text-xs font-medium text-accent-deep">
            Teacher
          </span>
        )}
      </span>
      <span className={cn(text.meta, 'block truncate tabular')}>
        {[p.role === 'STUDENT' ? p.tag : p.tag, p.courses.join(', ')].filter(Boolean).join(' · ')}
      </span>
    </span>
  );
}

export function SearchBox({
  value,
  onChange,
  placeholder,
  autoFocus,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  autoFocus?: boolean;
}) {
  return (
    <label className="relative block">
      <Search
        className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-ink-faint"
        aria-hidden
      />
      <input
        value={value}
        autoFocus={autoFocus}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        className="h-11 w-full rounded-field border border-line bg-surface pl-10 pr-4 text-md text-ink outline-none transition-[border-color,box-shadow] duration-[var(--dur-micro)] placeholder:text-ink-faint hover:border-line-strong focus-visible:border-accent focus-visible:ring-[3px] focus-visible:ring-accent-soft"
      />
    </label>
  );
}

/** Adds people to a group: anyone the viewer can reach, limited to the group's course if it has one. */
export function PeoplePicker({
  title,
  description,
  exclude,
  courseCode,
  conversationId,
  onClose,
}: {
  title: string;
  description: string;
  exclude: string[];
  courseCode: string | null;
  conversationId: string;
  onClose: () => void;
}) {
  const dir = useQuery(messageQueries.directory());
  const add = useAddMembers();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const people = useMemo(
    () =>
      (dir.data?.people ?? []).filter(
        (p) => !exclude.includes(p.id) && (!courseCode || p.courses.includes(courseCode)),
      ),
    [dir.data, exclude, courseCode],
  );
  const toggle = (id: string) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={title} description={description} className="max-w-[520px]">
        {dir.isPending ? (
          <p className={text.meta}>Loading people…</p>
        ) : people.length === 0 ? (
          <p className={text.caption}>Everyone you can add is already here.</p>
        ) : (
          <PersonChecklist people={people} selected={selected} onToggle={toggle} />
        )}
        <DialogActions>
          <DialogClose asChild>
            <Button variant="ghost">Cancel</Button>
          </DialogClose>
          <Button
            disabled={!selected.size || add.isPending}
            onClick={() =>
              add.mutate(
                { id: conversationId, userIds: [...selected] },
                { onSuccess: onClose, onError: (e) => toast.error((e as Error).message) },
              )
            }
          >
            Add {selected.size || ''}
          </Button>
        </DialogActions>
      </DialogContent>
    </Dialog>
  );
}
