import { cn } from '@/lib/utils';

/** Thin rounded progress bar; the fill grows in on mount. */
export function ProgressBar({
  value,
  className,
  fill = 'bg-accent',
  label,
}: {
  value: number;
  className?: string;
  /** A background utility for the fill, e.g. a tintSolid value. */
  fill?: string;
  label?: string;
}) {
  const v = Math.max(0, Math.min(100, value));
  return (
    <div
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={v}
      aria-label={label}
      className={cn('glass-inlay h-2 overflow-hidden rounded-full bg-shell', className)}
    >
      <div
        className={cn(
          'animate-grow h-full origin-left rounded-full transition-[width] duration-[var(--dur-slow)] ease-[var(--ease-out)]',
          fill,
        )}
        style={{ width: `${v}%` }}
      />
    </div>
  );
}
