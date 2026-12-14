import type { SessionKind, TeacherSessionItem } from '@ailab/contracts';
import { CalendarPlus } from 'lucide-react';
import { useState } from 'react';
import { toast } from '@/components/ui/toast';
import { actionError } from '@/components/review/review-parts';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogActions,
  DialogClose,
  DialogContent,
  DialogTrigger,
} from '@/components/ui/dialog';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { Segmented } from '@/components/ui/segmented';
import { field } from '@/design/system';
import { useCreateSession, useUpdateSession } from '@/lib/teacher';
import { SESSION_KIND } from './parts';

const pad = (n: number) => String(n).padStart(2, '0');
const localDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const localTime = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

/**
 * Schedule a lecture, lab or tutorial (once or weekly), or with `editing` reschedule one.
 * Editing is controlled by the caller; adding brings its own button.
 */
export function SessionDialog({
  courseId,
  size = 'sm',
  editing,
  open: controlled,
  onOpenChange,
}: {
  courseId: string;
  size?: 'sm' | 'default';
  editing?: TeacherSessionItem;
  open?: boolean;
  onOpenChange?: (o: boolean) => void;
}) {
  const [own, setOwn] = useState(false);
  const open = controlled ?? own;
  const setOpen = onOpenChange ?? setOwn;
  const from = editing ? new Date(editing.startsAt) : null;
  const to = editing ? new Date(editing.endsAt) : null;
  const [kind, setKind] = useState<SessionKind>(editing?.kind ?? 'LECTURE');
  const [date, setDate] = useState(localDate(from ?? new Date()));
  const [start, setStart] = useState(from ? localTime(from) : '09:00');
  const [end, setEnd] = useState(to ? localTime(to) : '10:00');
  const [room, setRoom] = useState(editing?.room ?? '');
  const [weeks, setWeeks] = useState(1);
  const add = useCreateSession(courseId);
  const update = useUpdateSession();
  const create = editing ? update : add;
  const startsAt = new Date(`${date}T${start}`);
  const endsAt = new Date(`${date}T${end}`);
  const valid = !Number.isNaN(startsAt.getTime()) && endsAt > startsAt;

  return (
    <Dialog open={open} onOpenChange={(o) => !create.isPending && setOpen(o)}>
      {!editing && (
        <DialogTrigger asChild>
          <Button variant="outline" size={size}>
            <CalendarPlus aria-hidden /> Add session
          </Button>
        </DialogTrigger>
      )}
      <DialogContent
        title={editing ? 'Change this session' : 'Add a session'}
        description={
          editing
            ? 'Students see the new time in their calendar, and are told if an upcoming session moves.'
            : "It appears in the register and on students' calendars."
        }
      >
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!valid) return;
            const fields = {
              kind,
              room,
              // A title that was just the kind's name follows the kind.
              title:
                editing?.title && editing.title !== SESSION_KIND[editing.kind]
                  ? editing.title
                  : SESSION_KIND[kind],
              startsAt: startsAt.toISOString(),
              endsAt: endsAt.toISOString(),
            };
            const onError = (err: unknown) => toast.error(actionError(err));
            if (editing) {
              update.mutate(
                { id: editing.id, ...fields },
                {
                  onSuccess: () => {
                    setOpen(false);
                    toast.success('Session updated');
                  },
                  onError,
                },
              );
              return;
            }
            add.mutate(
              { ...fields, repeatWeeks: weeks },
              {
                onSuccess: () => {
                  setOpen(false);
                  setWeeks(1);
                  toast.success(weeks > 1 ? `${weeks} weekly sessions added` : 'Session added');
                },
                onError,
              },
            );
          }}
        >
          <Segmented
            label="Kind of session"
            value={kind}
            onChange={setKind}
            options={(['LECTURE', 'LAB', 'TUTORIAL'] as const).map((k) => ({
              value: k,
              label: SESSION_KIND[k],
            }))}
          />
          <FormField id="session-date" label="Date">
            <Input
              id="session-date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </FormField>
          <div className="grid grid-cols-2 gap-4">
            <FormField id="session-start" label="Starts">
              <Input
                id="session-start"
                type="time"
                value={start}
                onChange={(e) => setStart(e.target.value)}
              />
            </FormField>
            <FormField
              id="session-end"
              label="Ends"
              error={!valid && end ? 'It must end after it starts.' : undefined}
            >
              <Input
                id="session-end"
                type="time"
                value={end}
                onChange={(e) => setEnd(e.target.value)}
              />
            </FormField>
          </div>
          {!editing && (
            <FormField
              id="session-repeat"
              label="Repeat"
              hint={
                weeks > 1 && valid
                  ? `Every ${startsAt.toLocaleDateString(undefined, { weekday: 'long' })}, ${weeks} sessions in all.`
                  : undefined
              }
            >
              <select
                id="session-repeat"
                className={field}
                value={weeks}
                onChange={(e) => setWeeks(Number(e.target.value))}
              >
                <option value={1}>Only this date</option>
                {[2, 4, 6, 8, 10, 12, 14, 16, 18, 20].map((n) => (
                  <option key={n} value={n}>
                    Weekly for {n} weeks
                  </option>
                ))}
              </select>
            </FormField>
          )}
          <FormField id="session-room" label="Room (optional)">
            <Input
              id="session-room"
              value={room}
              onChange={(e) => setRoom(e.target.value)}
              placeholder="e.g. Computer Lab 1"
            />
          </FormField>
          <DialogActions>
            <DialogClose asChild>
              <Button type="button" variant="outline" disabled={create.isPending}>
                Cancel
              </Button>
            </DialogClose>
            <Button type="submit" disabled={!valid || create.isPending}>
              {create.isPending
                ? 'Saving…'
                : editing
                  ? 'Save'
                  : weeks > 1
                    ? `Add ${weeks} sessions`
                    : 'Add session'}
            </Button>
          </DialogActions>
        </form>
      </DialogContent>
    </Dialog>
  );
}
