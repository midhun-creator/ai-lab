import { useEffect, useRef } from 'react';
import { frameStep, spring, stepSpring, type Spring } from './glide';
import { reducedMotion } from './motion';

/*
 * Dock magnification for the compact navigation (DESIGN.md §7): a restrained take on the
 * macOS Dock. The icon under the pointer grows 18%, its neighbours 8%, the next ones 3%, on
 * a smooth curve of distance along the bar, so a sweep rolls the swell from icon to icon.
 *
 * - Transform only, on the icon drawing (`[data-dock-icon]`). The 44px buttons
 *   (`[data-dock-item]`), their hit areas and the glass bar never change size or move.
 * - Each icon rides the gel spring: it swells in quickly and settles back a little slower.
 * - The focal icon also lifts 2px toward the light and keeps full ink while the others ease
 *   slightly toward muted ink (--dock-f per item, --dock-m for the bar; theme.css).
 * - Keyboard focus magnifies the focused icon only. Touch, coarse pointers and reduced
 *   motion get nothing; the caller turns it off for the expanded sidebar.
 */

const PEAK = 0.18;
/** `data-dock-icon="small"` (the avatar) magnifies at half strength. */
const SMALL = 0.5;
/** Distances are measured in icon steps (the bar's own spacing), so the rail's tight column
 * and the bottom bar's wide spread swell alike: one step away ~8%, two steps ~3%. */
const REACH = 0.89;
/** Beyond this many steps an icon is untouched; the curve tapers to it smoothly. */
const CUTOFF = 3.7;
const LIFT = 2;
/** Springs (in percent of the peak): quick in, calmer out. */
const ENTER: [number, number] = [560, 40];
const LEAVE: [number, number] = [260, 30];

function falloff(d: number) {
  if (d >= CUTOFF) return 0;
  const t = Math.min(1, (CUTOFF - d) / (CUTOFF * 0.4));
  return (1 / (1 + (d / REACH) ** 2)) * t * t * (3 - 2 * t);
}

type Item = { el: HTMLElement; icon: HTMLElement; scale: number; center: number; s: Spring };

/**
 * Attach to the element holding the dock's items. `axis` is the direction the icons run in:
 * 'y' for the vertical rail (lifts toward the page), 'x' for the bottom bar (lifts upward).
 */
export function useDock<T extends HTMLElement>({
  axis,
  enabled = true,
}: {
  axis: 'x' | 'y';
  enabled?: boolean;
}) {
  const ref = useRef<T | null>(null);

  useEffect(() => {
    const root = ref.current;
    if (!root || !enabled) return;
    const fine = matchMedia('(hover: hover) and (pointer: fine)');
    let items: Item[] = [];
    let frame = 0;
    let last = 0;
    let pointer: number | null = null;
    let pitch = 46;

    const collect = () => {
      items = [...root.querySelectorAll<HTMLElement>('[data-dock-item]')].flatMap((el) => {
        const icon = el.querySelector<HTMLElement>('[data-dock-icon]');
        if (!icon || !el.getClientRects().length) return [];
        const r = el.getBoundingClientRect();
        const prev = items.find((i) => i.el === el);
        return [
          {
            el,
            icon,
            scale: PEAK * (icon.dataset.dockIcon === 'small' ? SMALL : 1),
            center: axis === 'x' ? r.left + r.width / 2 : r.top + r.height / 2,
            s: prev?.s ?? spring(0),
          },
        ];
      });
      // The typical step between neighbours (median, so the rail's group gaps don't count).
      const cs = items.map((it) => it.center).sort((a, b) => a - b);
      const gaps = cs
        .slice(1)
        .map((c, i) => c - (cs[i] ?? c))
        .sort((a, b) => a - b);
      pitch = gaps.length ? Math.max(gaps[Math.floor(gaps.length / 2)] ?? 46, 1) : 46;
    };

    const write = () => {
      let m = 0;
      for (const it of items) {
        const f = it.s.x / 100;
        m = Math.max(m, f);
        if (f <= 0.001) {
          it.icon.style.removeProperty('transform');
          it.el.style.removeProperty('--dock-f');
          continue;
        }
        const lift = (LIFT * f).toFixed(2);
        const move = axis === 'x' ? `0px, -${lift}px` : `${lift}px, 0px`;
        it.icon.style.transform = `translate(${move}) scale(${(1 + it.scale * f).toFixed(4)})`;
        it.el.style.setProperty('--dock-f', f.toFixed(3));
      }
      if (m <= 0.001) root.style.removeProperty('--dock-m');
      else root.style.setProperty('--dock-m', m.toFixed(3));
    };

    const tick = (now: number) => {
      const dt = frameStep(now, last);
      last = now;
      if (pointer !== null)
        for (const it of items) it.s.to = 100 * falloff(Math.abs(pointer - it.center) / pitch);
      let moving = false;
      for (const it of items) {
        const [k, c] = it.s.to > it.s.x ? ENTER : LEAVE;
        if (stepSpring(it.s, dt, k, c)) moving = true;
      }
      write();
      frame = moving || pointer !== null ? requestAnimationFrame(tick) : 0;
    };
    const kick = () => {
      if (frame) return;
      last = performance.now();
      frame = requestAnimationFrame(tick);
    };
    const allowed = (e?: PointerEvent) =>
      fine.matches &&
      !reducedMotion() &&
      (!e || e.pointerType === 'mouse' || e.pointerType === 'pen');

    const onMove = (e: PointerEvent) => {
      if (!allowed(e)) {
        if (pointer !== null && e.pointerType !== 'touch') release();
        return;
      }
      if (pointer === null) collect();
      pointer = axis === 'x' ? e.clientX : e.clientY;
      kick();
    };
    const release = () => {
      pointer = null;
      for (const it of items) it.s.to = 0;
      kick();
    };
    const onLeave = (e: PointerEvent) => {
      if (pointer !== null && e.pointerType !== 'touch') release();
    };
    // A scroll or resize under a still pointer would leave stale centres: let go until it moves.
    const onShift = () => {
      if (pointer !== null) release();
    };
    const onFocus = (e: FocusEvent) => {
      const item = (e.target as HTMLElement).closest<HTMLElement>('[data-dock-item]');
      if (pointer !== null || reducedMotion() || !item) return;
      if (!(e.target as HTMLElement).matches(':focus-visible')) return;
      collect();
      for (const it of items) it.s.to = it.el === item ? 100 : 0;
      kick();
    };
    const onBlur = () => {
      if (pointer === null) release();
    };

    // Marks the dock live for theme.css: its own hover circles step aside for the swell.
    const mark = () => {
      if (allowed()) root.dataset.dock = '';
      else delete root.dataset.dock;
    };
    mark();
    fine.addEventListener('change', mark);
    root.addEventListener('pointermove', onMove);
    root.addEventListener('pointerleave', onLeave);
    root.addEventListener('focusin', onFocus);
    root.addEventListener('focusout', onBlur);
    window.addEventListener('scroll', onShift, { capture: true, passive: true });
    window.addEventListener('resize', onShift);
    return () => {
      cancelAnimationFrame(frame);
      fine.removeEventListener('change', mark);
      delete root.dataset.dock;
      root.removeEventListener('pointermove', onMove);
      root.removeEventListener('pointerleave', onLeave);
      root.removeEventListener('focusin', onFocus);
      root.removeEventListener('focusout', onBlur);
      window.removeEventListener('scroll', onShift, { capture: true });
      window.removeEventListener('resize', onShift);
      for (const it of items) it.s.x = it.s.to = 0;
      write();
    };
  }, [axis, enabled]);

  return ref;
}
