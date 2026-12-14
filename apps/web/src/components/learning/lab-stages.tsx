import type { CodeStatus, LabStatus } from '@ailab/contracts';
import { Check, Code2, SearchCheck, ShieldCheck } from 'lucide-react';
import { useEffect, useState } from 'react';
import { text } from '@/design/system';
import { cn } from '@/lib/utils';

type StepState = 'done' | 'current' | 'todo' | 'attention';

/**
 * Where an experiment is in the lab flow: Code → Code review → Verified.
 * `code` is the student's own progress; `status` is the submitted code's review.
 */
export function labSteps(code: CodeStatus, status: LabStatus) {
  const submitted = ['SUBMITTED', 'IN_REVIEW', 'VERIFIED'].includes(status);
  const verified = status === 'VERIFIED';
  const correction = status === 'CORRECTION_REQUESTED';
  const steps: {
    key: string;
    label: string;
    detail: string;
    icon: typeof Code2;
    state: StepState;
  }[] = [
    {
      key: 'code',
      label: 'Code',
      detail: correction
        ? 'Fix and submit again'
        : submitted
          ? 'Submitted'
          : code === 'PASSED'
            ? 'Tests pass · ready to submit'
            : code === 'NOT_STARTED'
              ? 'Write and run your program'
              : 'In progress',
      icon: Code2,
      state: correction ? 'attention' : submitted ? 'done' : 'current',
    },
    {
      key: 'review',
      label: 'Code review',
      detail: verified
        ? 'Reviewed'
        : submitted
          ? 'With your teacher'
          : correction
            ? 'Correction requested'
            : 'After you submit',
      icon: SearchCheck,
      state: verified ? 'done' : submitted ? 'current' : 'todo',
    },
    {
      key: 'verified',
      label: 'Verified',
      detail: verified ? 'Correct, locked and counted' : 'Teacher confirms it works',
      icon: ShieldCheck,
      state: verified ? 'done' : 'todo',
    },
  ];
  return steps;
}

/** Shows the Verified seal moment the first time this experiment is seen verified. */
function useSealOnce(experimentId: string | undefined, verified: boolean) {
  const key = `ailab.sealed.${experimentId}`;
  const [seal] = useState(() => !!experimentId && verified && localStorage.getItem(key) === null);
  useEffect(() => {
    if (experimentId && verified) localStorage.setItem(key, '1');
  }, [experimentId, verified, key]);
  return seal;
}

export function LabStepper({
  code,
  status,
  experimentId,
  className,
}: {
  code: CodeStatus;
  status: LabStatus;
  /** Lets the Verified seal play once for this experiment. */
  experimentId?: string;
  className?: string;
}) {
  const steps = labSteps(code, status);
  const seal = useSealOnce(experimentId, status === 'VERIFIED');
  const doneCount = steps.filter((s) => s.state === 'done').length;
  return (
    <ol
      className={cn('relative grid grid-cols-3 gap-x-2 gap-y-6', className)}
      aria-label="Lab progress"
    >
      {/* Track behind the steps */}
      <span
        className="absolute left-[16.667%] right-[16.667%] top-6 h-1 rounded-full bg-shell"
        aria-hidden
      />
      <span
        className="absolute left-[16.667%] top-6 h-1 rounded-full bg-accent transition-[width] duration-[var(--dur-slow)] ease-[var(--ease-out)]"
        // The fill reaches the last step's centre: two gaps of a third each.
        style={{ width: `${(Math.min(doneCount, 2) / 2) * 66.667}%` }}
        aria-hidden
      />
      {steps.map((s) => (
        <li
          key={s.key}
          className="relative flex flex-col items-center text-center"
          aria-current={s.state === 'current' ? 'step' : undefined}
        >
          {seal && s.key === 'verified' && (
            <span
              className="animate-seal-ring absolute top-0 z-0 size-12 rounded-full bg-accent"
              aria-hidden
            />
          )}
          <span
            className={cn(
              'relative z-10 grid size-12 place-items-center rounded-full ring-4 ring-surface transition-colors duration-[var(--dur-element)]',
              seal && s.key === 'verified' && 'animate-seal',
              s.state === 'done' && 'bg-accent text-primary-foreground',
              s.state === 'current' && 'bg-primary text-primary-foreground',
              s.state === 'attention' && 'bg-danger text-primary-foreground',
              s.state === 'todo' && 'bg-shell text-ink-muted',
            )}
          >
            {s.state === 'done' ? (
              <Check className="size-5 animate-pop-in" aria-hidden />
            ) : (
              <s.icon className="size-5" aria-hidden />
            )}
            {s.state === 'current' && (
              <span
                className="absolute inset-0 animate-ping rounded-full bg-primary/20"
                aria-hidden
              />
            )}
          </span>
          <span className={cn(text.bodyStrong, 'mt-3')}>{s.label}</span>
          <span className={cn(text.meta, s.state === 'attention' && 'font-medium text-danger')}>
            {s.detail}
          </span>
        </li>
      ))}
    </ol>
  );
}
