import NumberFlow from '@number-flow/react';
import { useEffect, useState } from 'react';
import { duration, easing, reducedMotion } from '@/design/motion';

/**
 * The value to draw on the first frame, then the real one: counts, rings and bars rise to
 * their value as they arrive (DESIGN.md §7, "numbers count up"), and later move from the old
 * value to the new one. Under reduced motion it is the value from the start.
 */
export function useArrival(value: number, from = 0): number {
  const [shown, setShown] = useState(() => (reducedMotion() ? value : from));
  useEffect(() => {
    // Two frames, so the starting value is painted before it moves.
    let id = requestAnimationFrame(() => {
      id = requestAnimationFrame(() => setShown(value));
    });
    return () => cancelAnimationFrame(id);
  }, [value]);
  return shown;
}

/**
 * A number whose digits roll to their new value (NumberFlow). Screen readers get the final
 * value. `countUp` (default) starts from zero when it first appears; turn it off for numbers
 * that should only animate when they change, like a badge.
 */
export function Count({
  value,
  suffix,
  countUp = true,
  className,
}: {
  value: number;
  suffix?: string;
  countUp?: boolean;
  className?: string;
}) {
  const shown = useArrival(value, countUp ? 0 : value);
  const still = reducedMotion();
  return (
    <NumberFlow
      value={shown}
      suffix={suffix}
      className={className}
      animated={!still}
      willChange={false}
      transformTiming={{ duration: duration('slow'), easing: easing('out') }}
      spinTiming={{ duration: duration('slow'), easing: easing('out') }}
      opacityTiming={{ duration: duration('quick'), easing: easing('out') }}
    />
  );
}
