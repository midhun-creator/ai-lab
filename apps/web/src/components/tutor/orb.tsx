import { type CSSProperties, type RefObject, useEffect, useRef } from 'react';
import { cn } from '@/lib/utils';

export type OrbMood =
  'idle' | 'listening' | 'thinking' | 'speaking' | 'success' | 'error' | 'offline';

/**
 * The AI tutor's face: a glossy rose orb with two eyes that blink, look around and
 * follow the pointer. Styles and motion live in design/theme.css (`.orb`).
 */
export function TutorOrb({
  size = 40,
  mood = 'idle',
  track = false,
  className,
  style,
}: {
  size?: number;
  mood?: OrbMood;
  /** Eyes follow the pointer around the page. */
  track?: boolean;
  className?: string;
  style?: CSSProperties;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  useOrbGaze(ref, track);
  return (
    <span
      ref={ref}
      aria-hidden
      data-mood={mood}
      className={cn('orb', className)}
      style={{ fontSize: size, ...style }}
    >
      <span className="orb-glow" />
      <span className="orb-body">
        <span className="orb-face">
          <span className="orb-eyes">
            <span className="orb-eye" />
            <span className="orb-eye" />
          </span>
        </span>
      </span>
    </span>
  );
}

/** Points the orb's eyes at the pointer (--gx / --gy in -1…1), once per frame at most. */
export function useOrbGaze(ref: RefObject<HTMLElement | null>, enabled: boolean) {
  useEffect(() => {
    const el = ref.current;
    if (!enabled || !el || matchMedia('(pointer: coarse)').matches) return;
    let frame = 0;
    let idle = 0;
    let px = 0;
    let py = 0;
    const apply = () => {
      frame = 0;
      const r = el.getBoundingClientRect();
      const dx = px - (r.left + r.width / 2);
      const dy = py - (r.top + r.height / 2);
      const d = Math.hypot(dx, dy) || 1;
      // Full turn within ~500px, softer further away.
      const k = Math.min(1, d / 500);
      el.style.setProperty('--gx', ((dx / d) * k).toFixed(3));
      el.style.setProperty('--gy', ((dy / d) * k).toFixed(3));
    };
    const onMove = (e: PointerEvent) => {
      px = e.clientX;
      py = e.clientY;
      if (!frame) frame = requestAnimationFrame(apply);
      // Drift back to centre when the pointer rests.
      window.clearTimeout(idle);
      idle = window.setTimeout(() => {
        el.style.setProperty('--gx', '0');
        el.style.setProperty('--gy', '0');
      }, 2500);
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => {
      window.removeEventListener('pointermove', onMove);
      cancelAnimationFrame(frame);
      window.clearTimeout(idle);
    };
  }, [ref, enabled]);
}
