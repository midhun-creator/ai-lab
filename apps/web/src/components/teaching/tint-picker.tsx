import { TINTS, type Tint } from '@ailab/contracts';
import { Check } from 'lucide-react';
import { tintSolid } from '@/design/system';
import { cn } from '@/lib/utils';

const TINT_NAME: Record<Tint, string> = {
  sage: 'Sage',
  lavender: 'Lavender',
  blue: 'Blue',
  sand: 'Sand',
  clay: 'Clay',
};

/** Pick one of the course colours from the design system. */
export function TintPicker({ value, onChange }: { value: Tint; onChange: (t: Tint) => void }) {
  return (
    <div role="radiogroup" aria-label="Colour" className="flex flex-wrap gap-2.5">
      {TINTS.map((t) => (
        <button
          key={t}
          type="button"
          role="radio"
          aria-checked={value === t}
          aria-label={TINT_NAME[t]}
          title={TINT_NAME[t]}
          onClick={() => onChange(t)}
          className={cn(
            'grid size-10 place-items-center rounded-full ring-offset-2 ring-offset-surface transition-shadow duration-[var(--dur-micro)] focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-accent-soft',
            tintSolid[t],
            value === t && 'ring-2 ring-ink',
          )}
        >
          {value === t && <Check className="size-4 text-ink" aria-hidden />}
        </button>
      ))}
    </div>
  );
}
