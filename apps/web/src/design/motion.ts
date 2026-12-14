import { useEffect, useRef } from 'react';
import { prefersReducedMotion } from '@/lib/preferences';

/**
 * Motion system, scripted side (DESIGN.md §7).
 *
 * theme.css is the single source of truth for every duration, easing and spring; this module
 * reads those tokens so choreography written in TypeScript can never drift from CSS. Animations
 * run on the Web Animations API: transform and opacity only, off the main thread, interruptible,
 * and with no animation library.
 *
 * Rules:
 * - Use a token by purpose (`'quick'`, `'spring-snappy'` …), not a number.
 * - Run animations through a `MotionScope`, so unmounting or a new state cancels them cleanly.
 * - Reduced motion is handled here: durations collapse to 0 and choreography lands on its end
 *   state immediately, so application logic waiting on it still runs in the same order.
 */

export type DurationToken =
  | 'micro'
  | 'quick'
  | 'exit'
  | 'element'
  | 'enter'
  | 'panel'
  | 'slow'
  | 'spring-snappy'
  | 'spring-bouncy'
  | 'spring-gentle';

export type EasingToken =
  | 'out'
  | 'in'
  | 'in-out'
  | 'spring'
  | 'spring-snappy'
  | 'spring-bouncy'
  | 'spring-gentle'
  | 'linear';

const cache = new Map<string, string>();

function token(name: string): string {
  const hit = cache.get(name);
  if (hit !== undefined) return hit;
  const v = getComputedStyle(document.documentElement).getPropertyValue(`--${name}`).trim();
  cache.set(name, v);
  return v;
}

/** Milliseconds for a duration token (or a number passed through). */
export function duration(d: DurationToken | number): number {
  if (typeof d === 'number') return d;
  const raw = token(`dur-${d}`);
  // Tokens may alias another (e.g. --dur-toggle: var(--dur-quick)); computed values are resolved.
  return raw.endsWith('ms') ? parseFloat(raw) : parseFloat(raw) * 1000;
}

/** A CSS easing string for an easing token, usable by WAAPI. */
export function easing(e: EasingToken): string {
  if (e === 'linear') return 'linear';
  return token(e.startsWith('spring-') ? e : `ease-${e}`);
}

/** True when the user (or the OS) asked for less motion. */
export function reducedMotion(): boolean {
  return prefersReducedMotion();
}

export interface MotionOptions {
  /** Defaults to the spring's own settle time for spring easings, else `element`. */
  duration?: DurationToken | number;
  easing?: EasingToken;
  delay?: number;
  fill?: FillMode;
  iterations?: number;
  composite?: CompositeOperation;
}

/** Element.animate with tokens and reduced-motion handling. */
export function animate(
  el: Element,
  keyframes: Keyframe[] | PropertyIndexedKeyframes,
  opts: MotionOptions = {},
): Animation {
  const ease = opts.easing ?? 'out';
  const dur =
    opts.duration ??
    (ease.startsWith('spring-') ? (ease as DurationToken) : ('element' as DurationToken));
  const still = reducedMotion();
  return el.animate(keyframes, {
    duration: still ? 0 : duration(dur),
    easing: easing(ease),
    delay: still ? 0 : (opts.delay ?? 0),
    fill: opts.fill ?? 'both',
    iterations: still && opts.iterations === Infinity ? 1 : (opts.iterations ?? 1),
    composite: opts.composite,
  });
}

/** Resolves when an animation ends or is cancelled (never rejects). */
export function settled(a: Animation | Animation[]): Promise<void> {
  const list = Array.isArray(a) ? a : [a];
  return Promise.all(list.map((x) => x.finished.catch(() => undefined))).then(() => undefined);
}

/**
 * Owns a component's running animations, timers and frames. `cancel()` stops all of them;
 * `useMotionScope` calls it on unmount, so nothing animates or fires after the component is gone.
 */
export class MotionScope {
  private readonly animations = new Set<Animation>();
  private readonly timers = new Set<ReturnType<typeof setTimeout>>();
  private readonly frames = new Set<number>();
  private readonly nodes = new Set<Element>();
  private generation = 0;

  /**
   * Hands a node made for an animation (a particle, a copy of a dot) to the scope; `cancel()`
   * removes it. Pair it with `dispose` for removal when its animation ends normally.
   */
  own<T extends Element>(el: T): T {
    this.nodes.add(el);
    return el;
  }

  /** Removes `el` when `a` finishes or is cancelled (promise-based: no reliance on events). */
  dispose(a: Animation, el: Element) {
    const gone = () => {
      el.remove();
      this.nodes.delete(el);
    };
    a.finished.then(gone, gone);
    return a;
  }

  animate(el: Element, keyframes: Keyframe[] | PropertyIndexedKeyframes, opts?: MotionOptions) {
    const a = animate(el, keyframes, opts);
    // Kept after finishing too: a filled animation still holds its end state until cancelled.
    this.animations.add(a);
    a.addEventListener('cancel', () => this.animations.delete(a));
    return a;
  }

  /**
   * A delay that resolves `false` if the scope was cancelled meanwhile. Reduced motion skips it,
   * unless `hold` says the pause is for reading (a confirmation), not for movement to finish.
   */
  wait(ms: number, { hold = false }: { hold?: boolean } = {}): Promise<boolean> {
    const gen = this.generation;
    return new Promise((resolve) => {
      const t = setTimeout(
        () => {
          this.timers.delete(t);
          resolve(gen === this.generation);
        },
        reducedMotion() && !hold ? 0 : ms,
      );
      this.timers.add(t);
    });
  }

  frame(cb: FrameRequestCallback) {
    const id = requestAnimationFrame((t) => {
      this.frames.delete(id);
      cb(t);
    });
    this.frames.add(id);
    return id;
  }

  /** Still the same run? Choreography checks this after each await. */
  token() {
    const gen = this.generation;
    return () => gen === this.generation;
  }

  cancel() {
    this.generation++;
    for (const a of this.animations) a.cancel();
    for (const t of this.timers) clearTimeout(t);
    for (const f of this.frames) cancelAnimationFrame(f);
    for (const n of this.nodes) n.remove();
    this.animations.clear();
    this.timers.clear();
    this.frames.clear();
    this.nodes.clear();
  }
}

export function useMotionScope(): MotionScope {
  const ref = useRef<MotionScope | null>(null);
  ref.current ??= new MotionScope();
  useEffect(() => {
    const scope = ref.current!;
    return () => scope.cancel();
  }, []);
  return ref.current;
}
