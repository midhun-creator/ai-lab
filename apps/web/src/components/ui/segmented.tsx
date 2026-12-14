import { segmented } from '@/design/system';
import { cn } from '@/lib/utils';
import { SlidingIndicator } from './sliding-indicator';

const { track, item, active, indicator } = segmented;

/** Segmented control for local state (Light / Dark, 6 / 12 months …). */
export function Segmented<T extends string>({
  value,
  onChange,
  options,
  label,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string; disabled?: boolean }[];
  label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className={track}>
      <SlidingIndicator active='[aria-checked="true"]' watch={value} className={indicator} />
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          disabled={o.disabled}
          onClick={() => onChange(o.value)}
          className={cn(
            item,
            value === o.value && active,
            'disabled:cursor-not-allowed disabled:opacity-50',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
