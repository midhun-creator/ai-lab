import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import { frameStep, spring, stepSpring as step } from '@/design/glide';
import { reducedMotion } from '@/design/motion';
import { cn } from '@/lib/utils';

/** Attributes that mark the current item in our navs, tabs, menus and listboxes. */
const CURRENT_ATTRS = [
  'aria-selected',
  'aria-checked',
  'aria-current',
  'data-status',
  'data-highlighted',
];

/**
 * The highlight behind the current item of a nav, tab bar, segmented control, menu or result
 * list, as one shape that glides from item to item on a gel spring instead of jumping. Place it
 * as the first child of the positioned element that holds the items; the items paint above it.
 *
 * It follows the item matching `active` whenever that item changes (it watches the items'
 * current-item attributes, and `watch` if given). When the items change size it follows
 * instantly, so it never trails. With `scroll`, a scrolling list glides along with it to keep
 * the current item in view. The first placement and reduced motion are instant; when no item
 * matches (the pointer left a menu) it fades out, and comes back in place.
 */
export function SlidingIndicator({
  active,
  watch,
  scroll = false,
  className,
}: {
  /** CSS selector for the current item, e.g. `[data-status="active"]`. */
  active: string;
  /** Anything else that changes when the current item may have changed (a path, a value). */
  watch?: unknown;
  /** Glide the scrolling parent to keep the current item in view (long lists). */
  scroll?: boolean;
  /** The highlight's look: colour, shadow, radius. */
  className?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const shown = useRef(false);
  const s = useRef({ x: spring(), y: spring(), w: spring(), h: spring(), top: spring() });
  const frame = useRef(0);
  const scrolling = useRef(false);

  const write = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const { x, y, w, h } = s.current;
    el.style.transform = `translate3d(${x.x}px, ${y.x}px, 0)`;
    el.style.width = `${w.x}px`;
    el.style.height = `${h.x}px`;
  }, []);

  const run = useCallback(() => {
    if (frame.current) return;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = frameStep(now, last);
      last = now;
      const { x, y, w, h, top } = s.current;
      let moving = [x, y, w, h].map((sp) => step(sp, dt)).some(Boolean);
      write();
      const box = ref.current?.parentElement;
      if (scrolling.current && box) {
        scrolling.current = step(top, dt);
        box.scrollTop = top.x;
        moving ||= scrolling.current;
      }
      frame.current = moving ? requestAnimationFrame(tick) : 0;
    };
    frame.current = requestAnimationFrame(tick);
  }, [write]);

  const place = useCallback(
    (animate: boolean) => {
      const el = ref.current;
      const box = el?.parentElement;
      if (!el || !box) return;
      const target = box.querySelector<HTMLElement>(active);
      if (!target || target.offsetWidth === 0) {
        el.style.opacity = '0';
        shown.current = false;
        return;
      }
      const b = box.getBoundingClientRect();
      const r = target.getBoundingClientRect();
      const to = {
        x: r.left - b.left - box.clientLeft + box.scrollLeft,
        y: r.top - b.top - box.clientTop + box.scrollTop,
        w: r.width,
        h: r.height,
      };
      const sp = s.current;
      const instant = !animate || !shown.current || reducedMotion();
      for (const k of ['x', 'y', 'w', 'h'] as const) {
        sp[k].to = to[k];
        if (instant) {
          sp[k].x = to[k];
          sp[k].v = 0;
        }
      }

      // Keep the current item in view, gliding the list on the same spring.
      if (scroll && animate && box.scrollHeight > box.clientHeight) {
        const pad = 8;
        const from = scrolling.current ? sp.top.to : box.scrollTop;
        let next = from;
        if (to.y - pad < from) next = to.y - pad;
        else if (to.y + to.h + pad > from + box.clientHeight)
          next = to.y + to.h + pad - box.clientHeight;
        next = Math.max(0, Math.min(next, box.scrollHeight - box.clientHeight));
        if (next !== from) {
          if (reducedMotion()) box.scrollTop = next;
          else {
            if (!scrolling.current) sp.top = { x: box.scrollTop, v: 0, to: next };
            else sp.top.to = next;
            scrolling.current = true;
          }
        }
      }

      el.style.opacity = '1';
      shown.current = true;
      if (instant) write();
      if (!instant || scrolling.current) run();
    },
    [active, scroll, run, write],
  );

  // Before paint, so the highlight is never a frame behind the item it belongs to.
  useLayoutEffect(() => place(true), [watch, place]);

  useEffect(() => {
    const box = ref.current?.parentElement;
    if (!box) return;
    const follow = () => place(false);
    const ro = new ResizeObserver(follow);
    ro.observe(box);
    box.querySelectorAll('a, button, [role="radio"]').forEach((n) => ro.observe(n));
    // The current item changed without a re-render here (a menu's pointer or arrow keys).
    const mo = new MutationObserver(() => place(true));
    mo.observe(box, { subtree: true, attributes: true, attributeFilter: CURRENT_ATTRS });
    // Your own scrolling always wins over the list's glide.
    const stop = () => (scrolling.current = false);
    box.addEventListener('wheel', stop, { passive: true });
    box.addEventListener('touchstart', stop, { passive: true });
    return () => {
      ro.disconnect();
      mo.disconnect();
      box.removeEventListener('wheel', stop);
      box.removeEventListener('touchstart', stop);
      cancelAnimationFrame(frame.current);
      frame.current = 0;
    };
  }, [place]);

  return <span ref={ref} aria-hidden className={cn('sliding-indicator', className)} />;
}
