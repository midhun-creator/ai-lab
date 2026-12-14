import type { ReactNode } from 'react';
import { useArrival } from '@/components/ui/count';
import { cn } from '@/lib/utils';

/** Circular progress in the accent colour (or a status colour), with content in the middle. */
export function ProgressRing({
  value,
  size = 96,
  stroke = 9,
  tone = 'accent',
  label,
  children,
  className,
}: {
  /** 0–100 */
  value: number;
  size?: number;
  stroke?: number;
  tone?: 'accent' | 'success' | 'warning' | 'danger' | 'on-stage';
  /** Accessible description, e.g. "Attendance 92%". */
  label?: string;
  children?: ReactNode;
  className?: string;
}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  // Draws from empty as it appears, then from the old value to a new one.
  const v = useArrival(Math.max(0, Math.min(100, value)));
  const color = {
    accent: 'text-accent',
    success: 'text-success',
    warning: 'text-warning',
    danger: 'text-danger',
    'on-stage': 'text-on-stage',
  }[tone];
  return (
    <div
      className={cn('relative grid shrink-0 place-items-center', className)}
      style={{ width: size, height: size }}
      role={label ? 'img' : undefined}
      aria-label={label}
    >
      <svg width={size} height={size} className="-rotate-90" aria-hidden>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          strokeWidth={stroke}
          className="stroke-current text-line-soft opacity-80"
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - v / 100)}
          className={cn(
            'stroke-current transition-[stroke-dashoffset] duration-[var(--dur-slow)] ease-[var(--ease-out)]',
            color,
          )}
        />
      </svg>
      {children && <div className="absolute inset-0 grid place-items-center">{children}</div>}
    </div>
  );
}
