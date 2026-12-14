import { Check, CloudOff, Loader2 } from 'lucide-react';
import type { SaveState } from '@/lib/use-autosave';
import { formatRelative } from '@/lib/utils';
import { cn } from '@/lib/utils';

/** "Saving…" / "Saved 2 minutes ago" / "Not saved" next to an editor. */
export function SaveIndicator({
  state,
  savedAt,
  className,
}: {
  state: SaveState;
  savedAt: string | null;
  className?: string;
}) {
  return (
    <span
      role="status"
      className={cn('inline-flex items-center gap-1.5 text-sm text-ink-muted', className)}
    >
      {state === 'saving' ? (
        <>
          <Loader2 className="size-3.5 animate-spin" aria-hidden /> Saving…
        </>
      ) : state === 'error' ? (
        <span className="inline-flex items-center gap-1.5 text-danger">
          <CloudOff className="size-3.5" aria-hidden /> Not saved, retrying when you type
        </span>
      ) : savedAt ? (
        <>
          <Check className="size-3.5 text-success" aria-hidden /> Saved {formatRelative(savedAt)}
        </>
      ) : (
        'Saves automatically'
      )}
    </span>
  );
}
