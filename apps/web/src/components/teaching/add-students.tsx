import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Search, UserPlus, UsersRound } from 'lucide-react';
import { useDeferredValue, useState } from 'react';
import { toast } from '@/components/ui/toast';
import { actionError } from '@/components/review/review-parts';
import { UserAvatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogActions,
  DialogClose,
  DialogContent,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Segmented } from '@/components/ui/segmented';
import { Skeleton } from '@/components/ui/skeleton';
import { text, surface } from '@/design/system';
import { teacherQueries, useEnrol } from '@/lib/teacher';
import { cn } from '@/lib/utils';

type Mode = 'pick' | 'batch';

/**
 * Enrol students in a class: pick them one by one (search by name or registration number) or
 * add a whole batch at once. They see the class as soon as it is published.
 */
export function AddStudents({ courseId, published }: { courseId: string; published: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <UserPlus aria-hidden /> Add students
        </Button>
      </DialogTrigger>
      <DialogContent
        title="Add students"
        description={
          published
            ? 'They see the course straight away and get a notification.'
            : "They'll see the course once you publish it."
        }
        className="max-w-[560px]"
      >
        {open && <Picker courseId={courseId} onDone={() => setOpen(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function Picker({ courseId, onDone }: { courseId: string; onDone: () => void }) {
  const [mode, setMode] = useState<Mode>('pick');
  const [q, setQ] = useState('');
  const search = useDeferredValue(q.trim());
  const data = useQuery({
    ...teacherQueries.candidates(courseId, search),
    placeholderData: keepPreviousData,
  });
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [batchId, setBatchId] = useState<string | null>(null);
  const enrol = useEnrol(courseId);

  const toggle = (id: string) =>
    setPicked((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const count =
    mode === 'pick'
      ? picked.size
      : (data.data?.batches.find((b) => b.id === batchId)?.notEnrolled ?? 0);

  const submit = () =>
    enrol.mutate(mode === 'pick' ? { studentIds: [...picked] } : { batchId }, {
      onSuccess: (r) => {
        toast.success(
          r.added
            ? `Added ${r.added} student${r.added === 1 ? '' : 's'}`
            : 'They were already in the course',
        );
        onDone();
      },
      onError: (e) => toast.error(actionError(e)),
    });

  return (
    <div className="grid gap-4">
      <Segmented
        label="Add"
        value={mode}
        onChange={setMode}
        options={[
          { value: 'pick', label: 'Choose students' },
          { value: 'batch', label: 'A whole batch' },
        ]}
      />
      {mode === 'pick' ? (
        <>
          <label className="relative">
            <span className="sr-only">Search students</span>
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-ink-faint"
              aria-hidden
            />
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Name or registration no."
              className="pl-10"
              autoFocus
            />
          </label>
          <div className="max-h-72 overflow-y-auto rounded-tile border border-line-soft">
            {!data.data ? (
              <div className="grid gap-2 p-3">
                {[0, 1, 2].map((i) => (
                  <Skeleton key={i} className="h-10 rounded-tile" />
                ))}
              </div>
            ) : data.data.students.length ? (
              <ul>
                {data.data.students.map((s) => (
                  <li key={s.id} className="border-b border-line-soft last:border-0">
                    <label
                      className={cn(
                        surface.row,
                        'flex cursor-pointer items-center gap-3 px-3 py-2.5',
                      )}
                    >
                      <input
                        type="checkbox"
                        className="size-4 accent-accent"
                        checked={picked.has(s.id)}
                        onChange={() => toggle(s.id)}
                      />
                      <UserAvatar name={s.fullName} className="size-8" />
                      <span className="min-w-0 flex-1">
                        <span className={cn(text.bodyStrong, 'block truncate')}>{s.fullName}</span>
                        <span className={text.meta}>
                          {s.registrationNo ?? '—'}
                          {s.batch && ` · ${s.batch}`}
                        </span>
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            ) : (
              <p className={cn(text.caption, 'p-6 text-center')}>
                {search
                  ? 'No one by that name or number who isn’t already in the course.'
                  : 'Everyone is already in the course.'}
              </p>
            )}
          </div>
        </>
      ) : (
        <div role="radiogroup" aria-label="Batch" className="grid gap-2">
          {!data.data ? (
            <Skeleton className="h-14 rounded-tile" />
          ) : data.data.batches.length ? (
            data.data.batches.map((b) => (
              <label
                key={b.id}
                className={cn(
                  'flex cursor-pointer items-center gap-3 rounded-tile border border-line-soft px-4 py-3 transition-colors duration-[var(--dur-micro)] hover:bg-surface-hover',
                  batchId === b.id && 'border-accent bg-accent-soft/40',
                  !b.notEnrolled && 'pointer-events-none opacity-50',
                )}
              >
                <input
                  type="radio"
                  name="batch"
                  className="size-4 accent-accent"
                  checked={batchId === b.id}
                  disabled={!b.notEnrolled}
                  onChange={() => setBatchId(b.id)}
                />
                <UsersRound className="size-4 text-ink-muted" aria-hidden />
                <span className={cn(text.bodyStrong, 'flex-1')}>{b.label}</span>
                <span className={text.meta}>
                  {b.notEnrolled ? `${b.notEnrolled} of ${b.students} to add` : 'All in the course'}
                </span>
              </label>
            ))
          ) : (
            <p className={text.caption}>No batches are set up in your institution.</p>
          )}
        </div>
      )}
      <DialogActions>
        <DialogClose asChild>
          <Button type="button" variant="outline">
            Cancel
          </Button>
        </DialogClose>
        <Button type="button" disabled={!count || enrol.isPending} onClick={submit}>
          {enrol.isPending
            ? 'Adding…'
            : count
              ? `Add ${count} student${count === 1 ? '' : 's'}`
              : 'Add students'}
        </Button>
      </DialogActions>
    </div>
  );
}
