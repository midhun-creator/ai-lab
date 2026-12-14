import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion } from '@/design/system';
import { LogoMark } from '@/components/logo';
import { prefersReducedMotion } from '@/lib/preferences';

const PLAYED_KEY = 'ailab-intro-played';
type Phase = 'idle' | 'stage' | 'fly' | 'reveal';
const REPLAY_EVENT = 'ailab:replay-intro';

/** Settings → "Replay intro" calls this. */
export function replayIntro() {
  window.dispatchEvent(new Event(REPLAY_EVENT));
}

/**
 * Opening animation (DESIGN.md §7): the green stage fades in with the logo → the logo flies to
 * the rail → a circle grows out of the logo and uncovers the app → the page builds in.
 * Plays once per browser session after sign-in, and again from "Replay intro".
 *
 * While the stage covers the app, the app's own build-in animations are held (`holding`, which
 * the shell turns into .intro-hold) and released as the circle opens, so nothing has to be
 * re-rendered at that moment. A replay rebuilds the page once the stage fully covers it.
 */
export function useIntro() {
  const [phase, setPhase] = useState<Phase>(() =>
    sessionStorage.getItem(PLAYED_KEY) || prefersReducedMotion() ? 'idle' : 'stage',
  );
  /** Changes when a replay's stage covers the page, so the page builds in afresh. */
  const [runId, setRunId] = useState(0);
  const replaying = useRef(false);

  const play = useCallback(() => {
    if (prefersReducedMotion()) return;
    replaying.current = true;
    setPhase('stage');
  }, []);

  /** The stage has faded in and hides the app completely. */
  const onCovered = useCallback(() => {
    if (!replaying.current) return;
    replaying.current = false;
    setRunId((n) => n + 1);
  }, []);

  useEffect(() => {
    if (phase !== 'idle') sessionStorage.setItem(PLAYED_KEY, '1');
  }, [phase]);

  useEffect(() => {
    window.addEventListener(REPLAY_EVENT, play);
    return () => window.removeEventListener(REPLAY_EVENT, play);
  }, [play]);

  return {
    phase,
    setPhase,
    runId,
    play,
    onCovered,
    holding: phase === 'stage' || phase === 'fly',
  };
}

export function IntroOverlay({
  phase,
  setPhase,
  onCovered,
}: {
  phase: Phase;
  setPhase: (p: Phase) => void;
  onCovered: () => void;
}) {
  const logoRef = useRef<HTMLDivElement>(null);
  const [target, setTarget] = useState<{ x: number; y: number; scale: number } | null>(null);

  useEffect(() => {
    if (phase === 'idle') return;
    const timers: number[] = [];
    if (phase === 'stage') {
      setTarget(null);
      timers.push(window.setTimeout(onCovered, motion.intro.coverMs));
      timers.push(window.setTimeout(() => setPhase('fly'), motion.intro.stageMs));
    }
    if (phase === 'fly') {
      const el = document.querySelector<HTMLElement>('[data-intro-target]');
      const r = el?.getBoundingClientRect();
      const visible = r && r.width > 0;
      setTarget(
        visible
          ? {
              x: r.left + r.width / 2,
              y: r.top + r.height / 2,
              scale: motion.intro.railLogoPx / motion.intro.stageLogoPx,
            }
          : { x: window.innerWidth / 2, y: window.innerHeight / 2, scale: 0.6 },
      );
      timers.push(window.setTimeout(() => setPhase('reveal'), motion.intro.flyMs + 20));
    }
    if (phase === 'reveal')
      timers.push(window.setTimeout(() => setPhase('idle'), motion.intro.revealMs));
    return () => timers.forEach(clearTimeout);
  }, [phase, setPhase, onCovered]);

  // Any key or click skips it.
  useEffect(() => {
    if (phase === 'idle') return;
    const skip = () => setPhase('idle');
    window.addEventListener('keydown', skip);
    return () => window.removeEventListener('keydown', skip);
  }, [phase, setPhase]);

  if (phase === 'idle') return null;

  const pos = target ?? { x: window.innerWidth / 2, y: window.innerHeight / 2, scale: 1 };

  return createPortal(
    <div
      aria-hidden
      onClick={() => setPhase('idle')}
      className={
        phase === 'reveal'
          ? 'intro-hole fixed inset-0 z-[100]'
          : 'intro-stage fixed inset-0 z-[100]'
      }
      style={
        {
          '--reveal-x': `${pos.x}px`,
          '--reveal-y': `${pos.y}px`,
          background:
            'radial-gradient(60% 60% at 50% 50%, color-mix(in oklab, var(--stage-lo), white 12%), var(--stage-lo))',
        } as React.CSSProperties
      }
    >
      <div
        ref={logoRef}
        className="absolute left-0 top-0 transition-transform ease-[var(--ease-in-out)]"
        style={{
          transitionDuration: `${motion.intro.flyMs}ms`,
          transform: `translate(${pos.x - motion.intro.stageLogoPx / 2}px, ${pos.y - motion.intro.stageLogoPx / 2}px) scale(${pos.scale})`,
        }}
      >
        <LogoMark
          draw
          className={
            phase === 'stage' ? 'logo-pulse size-28 text-on-stage' : 'size-28 text-on-stage'
          }
        />
      </div>
    </div>,
    document.body,
  );
}
