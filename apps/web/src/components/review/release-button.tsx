import { Send } from 'lucide-react';
import { useState } from 'react';
import { toast } from '@/components/ui/toast';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogActions,
  DialogClose,
  DialogContent,
  DialogTrigger,
} from '@/components/ui/dialog';
import { useReleaseGrades } from '@/lib/teacher';
import { actionError } from './review-parts';

/** Releases graded work to the students after a confirm; they are notified. */
export function ReleaseButton({
  ids,
  title,
  label = 'Release',
}: {
  ids: string[];
  title: string;
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  const release = useReleaseGrades();
  const n = ids.length;
  return (
    <Dialog open={open} onOpenChange={(o) => !release.isPending && setOpen(o)}>
      <DialogTrigger asChild>
        <Button size="sm">
          <Send aria-hidden /> {label}
        </Button>
      </DialogTrigger>
      <DialogContent
        title={`Release ${n === 1 ? 'this grade' : `${n} grades`}?`}
        description={`${title}: ${
          n === 1 ? 'the student' : 'each student'
        } will see their marks and feedback and get a notification.`}
      >
        <DialogActions>
          <DialogClose asChild>
            <Button variant="outline" disabled={release.isPending}>
              Not yet
            </Button>
          </DialogClose>
          <Button
            disabled={release.isPending}
            onClick={() =>
              release.mutate(ids, {
                onSuccess: (r) => {
                  setOpen(false);
                  toast.success(
                    r.released === 1 ? 'Grade released' : `${r.released} grades released`,
                  );
                },
                onError: (e) => toast.error(actionError(e)),
              })
            }
          >
            <Send aria-hidden /> {release.isPending ? 'Releasing…' : 'Release'}
          </Button>
        </DialogActions>
      </DialogContent>
    </Dialog>
  );
}
