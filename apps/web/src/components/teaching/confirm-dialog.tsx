import { type ReactNode, useState } from 'react';
import { toast } from '@/components/ui/toast';
import { actionError } from '@/components/review/review-parts';
import { Button } from '@/components/ui/button';
import { Dialog, DialogActions, DialogClose, DialogContent } from '@/components/ui/dialog';

/**
 * Ask before something that can't be undone (deleting, removing a student). Controlled by the
 * caller, so it can be opened from a menu item; errors from the server show as a toast.
 */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirm,
  onConfirm,
  done,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: ReactNode;
  confirm: string;
  onConfirm: () => Promise<unknown>;
  /** Toast once it worked. */
  done: string;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <Dialog open={open} onOpenChange={(o) => !busy && onOpenChange(o)}>
      <DialogContent title={title} description={description}>
        <DialogActions>
          <DialogClose asChild>
            <Button type="button" variant="outline" disabled={busy}>
              Cancel
            </Button>
          </DialogClose>
          <Button
            type="button"
            variant="danger"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await onConfirm();
                toast.success(done);
                onOpenChange(false);
              } catch (e) {
                toast.error(actionError(e));
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? 'Working…' : confirm}
          </Button>
        </DialogActions>
      </DialogContent>
    </Dialog>
  );
}
