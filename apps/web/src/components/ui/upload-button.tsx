import { Check, Loader2, type LucideIcon } from 'lucide-react';
import { type ReactNode, useRef, useState } from 'react';
import { Button, type ButtonProps } from '@/components/ui/button';
import { settled, useMotionScope } from '@/design/motion';
import { cn } from '@/lib/utils';

type State = 'idle' | 'working' | 'done' | 'failed';

/**
 * A button for sending work off (submitting code, uploading a file). Motion follows the real
 * request (DESIGN.md §7):
 * - working: a fill creeps in from the left and slows down. It's an honest "in progress",
 *   not a fake percentage;
 * - done: the fill completes, the button turns green and the icon becomes a check;
 * - failed: the fill drains away and the button gives a short shake.
 * `onUpload` must reject on failure (the caller still shows its own error message).
 */
export function UploadButton({
  onUpload,
  icon: Icon,
  children,
  workingLabel = 'Submitting…',
  doneLabel = 'Submitted',
  className,
  disabled,
  variant = 'outline',
  ...props
}: Omit<ButtonProps, 'onClick' | 'loading' | 'children'> & {
  onUpload: () => Promise<unknown>;
  icon: LucideIcon;
  children: ReactNode;
  workingLabel?: string;
  doneLabel?: string;
}) {
  const [state, setState] = useState<State>('idle');
  // Labels rise in when they change, not on first render.
  const used = useRef(false);
  const scope = useMotionScope();
  const btn = useRef<HTMLButtonElement>(null);
  const fill = useRef<HTMLSpanElement>(null);

  const start = async () => {
    if (state === 'working' || state === 'done') return;
    const bar = fill.current!;
    scope.cancel();
    used.current = true;
    setState('working');
    // Creeps towards 90% over a few seconds; the real answer decides the rest.
    scope.animate(
      bar,
      { transform: ['scaleX(0)', 'scaleX(0.6)', 'scaleX(0.9)'], offset: [0, 0.3, 1] },
      { duration: 4000, easing: 'out' },
    );
    try {
      await onUpload();
    } catch {
      const from = getComputedStyle(bar).transform;
      scope.cancel();
      setState('failed');
      scope.animate(bar, { transform: [from, 'scaleX(0)'] }, { duration: 'element', easing: 'in' });
      if (btn.current) {
        await settled(
          scope.animate(
            btn.current,
            { translate: ['0 0', '-5px 0', '4px 0', '-2px 0', '0 0'] },
            { duration: 'enter', easing: 'out' },
          ),
        );
      }
      setState('idle');
      return;
    }
    const from = getComputedStyle(bar).transform;
    scope.cancel();
    scope.animate(bar, { transform: [from, 'scaleX(1)'] }, { duration: 'quick', easing: 'out' });
    setState('done');
    if (await scope.wait(2400, { hold: true })) {
      // Label and colours return while the green fades, so the text never sits on a mismatch.
      setState('idle');
      await settled(
        scope.animate(bar, { opacity: [1, 0] }, { duration: 'element', easing: 'out' }),
      );
      scope.cancel();
    }
  };

  const done = state === 'done';
  return (
    <Button
      ref={btn}
      variant={variant}
      {...props}
      disabled={disabled}
      aria-busy={state === 'working' || undefined}
      aria-disabled={state === 'working' || done || undefined}
      onClick={() => void start()}
      className={cn(
        'relative isolate overflow-hidden transition-[color,background-color,border-color]',
        done && 'border-success text-surface hover:bg-success',
        className,
      )}
    >
      <span
        ref={fill}
        aria-hidden
        // At rest the fill is collapsed; the scripts animate `transform` from here.
        style={{ transform: 'scaleX(0)' }}
        className={cn(
          'absolute inset-0 -z-10 origin-left transition-colors duration-[var(--dur-element)]',
          done ? 'bg-success' : 'bg-success-soft',
        )}
      />
      <span
        key={state === 'failed' ? 'idle' : state}
        className={cn('inline-flex items-center gap-2', used.current && 'animate-swap')}
      >
        {state === 'working' ? (
          <Loader2 className="animate-spin" aria-hidden />
        ) : done ? (
          <Check className="animate-pop-in" aria-hidden />
        ) : (
          <Icon aria-hidden />
        )}
        {state === 'working' ? workingLabel : done ? doneLabel : children}
      </span>
      <span role="status" className="sr-only">
        {done ? doneLabel : ''}
      </span>
    </Button>
  );
}
