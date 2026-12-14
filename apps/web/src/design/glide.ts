import { useEffect } from 'react';
import { reducedMotion } from './motion';

/**
 * The gel spring every moving highlight rides (tuned to --spring-snappy: a quick rise and a
 * ~1% settle). Unlike a CSS transition it keeps its momentum when the target moves again
 * mid-glide, so holding an arrow key or sweeping the pointer flows instead of restarting.
 * Used by SlidingIndicator (tabs, menus, results) and by the row glide below.
 */
const STIFFNESS = 560;
const DAMPING = 40;
const REST = 0.05;

export type Spring = { x: number; v: number; to: number };
export const spring = (x = 0): Spring => ({ x, v: 0, to: x });

/** Step one spring by dt seconds (semi-implicit Euler: stable at frame-sized steps). Returns
 * whether it is still moving. A softer stiffness/damping pair gives a calmer settle. */
export function stepSpring(s: Spring, dt: number, stiffness = STIFFNESS, damping = DAMPING) {
  const a = -stiffness * (s.x - s.to) - damping * s.v;
  s.v += a * dt;
  s.x += s.v * dt;
  if (Math.abs(s.x - s.to) < REST && Math.abs(s.v) < REST) {
    s.x = s.to;
    s.v = 0;
    return false;
  }
  return true;
}

/** A frame's step in seconds, capped so a dropped frame or background tab never flings it. */
export const frameStep = (now: number, last: number) => Math.min((now - last) / 1000, 1 / 30);

/* ───────────── Row glide ─────────────
 * Every hoverable list row (`surface.row`, marked `.glide-row`) shares one highlight per list
 * that glides from row to row as the pointer moves, or as keyboard focus moves, on the same
 * gel spring as the search results. One delegated listener serves the whole app, so every
 * list gets it without its own wiring. The highlight is a span added as the list's first
 * child (theme.css, .glide-highlight); rows paint above it.
 *
 * Rules that keep it calm:
 * - Only real pointer movement drives it. Scrolling, resizing or content moving under a still
 *   pointer fades it out instead of letting it chase rows past the cursor; the next real move
 *   brings it back, placed on the row under the pointer (no slide from an old spot).
 * - Within one list it glides; entering a list, or coming back to it, it appears in place.
 * - A list never reaches past the card or layer its rows sit in.
 * - Mouse and trackpad only: a tap has no hover to follow. */

type Box = { x: Spring; y: Spring; w: Spring; h: Spring };

/** Where a list's rows stop belonging to one surface: a card, a glass layer, a dialog. */
const BOUNDARY =
  '.glass-block, .glass, .glass-menu, .glass-dark, [role="dialog"], [data-radix-popper-content-wrapper], main';

/** The list a row belongs to: its list element, or the nearest ancestor holding other rows,
 * but never beyond the card or layer the row sits in. */
function scopeOf(row: HTMLElement): HTMLElement | null {
  const edge = row.parentElement?.closest(BOUNDARY) ?? document.body;
  const list = row.parentElement?.closest<HTMLElement>('ul, ol, [role="list"], [role="listbox"]');
  if (list && edge.contains(list) && list !== edge) return list;
  let el = row.parentElement;
  while (el && el !== edge) {
    if (el.querySelectorAll('.glide-row').length > 1) return el;
    el = el.parentElement;
  }
  return row.parentElement;
}

export function useRowGlide() {
  useEffect(() => {
    let scope: HTMLElement | null = null;
    let mark: HTMLSpanElement | null = null;
    let row: HTMLElement | null = null;
    let shown = false;
    let frame = 0;
    let pending: PointerEvent | null = null;
    let moveFrame = 0;
    const box: Box = { x: spring(), y: spring(), w: spring(), h: spring() };

    const write = () => {
      if (!mark) return;
      mark.style.transform = `translate3d(${box.x.x}px, ${box.y.x}px, 0)`;
      mark.style.width = `${box.w.x}px`;
      mark.style.height = `${box.h.x}px`;
    };

    const stop = () => {
      cancelAnimationFrame(frame);
      frame = 0;
    };

    const run = () => {
      if (frame) return;
      let last = performance.now();
      const tick = (now: number) => {
        const dt = frameStep(now, last);
        last = now;
        const moving = [box.x, box.y, box.w, box.h].map((s) => stepSpring(s, dt)).some(Boolean);
        write();
        frame = moving ? requestAnimationFrame(tick) : 0;
      };
      frame = requestAnimationFrame(tick);
    };

    /** Fade out where it stands; the next appearance is placed, not slid. */
    const hide = () => {
      if (!shown && !row) return;
      stop();
      if (mark) mark.style.opacity = '0';
      shown = false;
      row = null;
    };

    const useScope = (next: HTMLElement) => {
      if (scope === next && mark?.isConnected) return;
      hide();
      scope = next;
      // Decided once per list: re-checking later would see our own `relative` and undo it.
      if (next.dataset.glideScope === undefined) {
        next.dataset.glideScope = getComputedStyle(next).position === 'static' ? 'static' : '';
      }
      mark = next.querySelector<HTMLSpanElement>(':scope > .glide-highlight');
      if (!mark) {
        mark = document.createElement('span');
        mark.className = 'glide-highlight';
        mark.setAttribute('aria-hidden', 'true');
        next.prepend(mark);
      }
    };

    const moveTo = (next: HTMLElement) => {
      const s = scopeOf(next);
      if (!s) return;
      useScope(s);
      if (next === row && shown) return;
      row = next;
      // Measure from the box the highlight is actually positioned in.
      const base = (mark?.offsetParent as HTMLElement | null) ?? s;
      const b = base.getBoundingClientRect();
      const r = next.getBoundingClientRect();
      const to = {
        x: r.left - b.left - base.clientLeft + base.scrollLeft,
        y: r.top - b.top - base.clientTop + base.scrollTop,
        w: r.width,
        h: r.height,
      };
      const instant = !shown || reducedMotion();
      for (const k of ['x', 'y', 'w', 'h'] as const) {
        if (instant) box[k] = spring(to[k]);
        else box[k].to = to[k];
      }
      if (instant) {
        stop();
        write();
        // Placed while invisible, then faded in: never a slide from where it last was.
        void mark?.offsetWidth;
      } else run();
      if (mark) mark.style.opacity = '1';
      shown = true;
    };

    const rowAt = (t: EventTarget | null) =>
      t instanceof Element ? t.closest<HTMLElement>('.glide-row') : null;

    /** Follow the row under the pointer, at most once a frame. */
    const follow = () => {
      moveFrame = 0;
      const e = pending;
      pending = null;
      if (!e) return;
      const r = rowAt(e.target);
      if (r) moveTo(r);
      else if (!(scope && e.target instanceof Node && scope.contains(e.target))) hide();
      // In the gaps between a list's rows it stays on the last row.
    };
    const onMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      pending = e;
      moveFrame ||= requestAnimationFrame(follow);
    };
    const onOut = (e: PointerEvent) => {
      if (!e.relatedTarget) hide(); // left the window
    };
    const onFocus = (e: FocusEvent) => {
      const r = rowAt(e.target);
      if (r && (e.target as Element).matches(':focus-visible')) moveTo(r);
      else if (shown && row && !row.contains(e.target as Node) && !scope?.matches(':hover')) hide();
    };
    // Content moving under a still pointer: fade out rather than chase rows.
    const onShift = () => hide();

    document.addEventListener('pointermove', onMove, { passive: true });
    document.addEventListener('pointerout', onOut);
    document.addEventListener('focusin', onFocus);
    document.addEventListener('scroll', onShift, { capture: true, passive: true });
    window.addEventListener('resize', onShift);
    return () => {
      document.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerout', onOut);
      document.removeEventListener('focusin', onFocus);
      document.removeEventListener('scroll', onShift, { capture: true });
      window.removeEventListener('resize', onShift);
      stop();
      cancelAnimationFrame(moveFrame);
      mark?.remove();
    };
  }, []);
}
