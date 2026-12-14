import { useEffect } from 'react';
import { reducedMotion } from './motion';

/** Furthest a magnetic element leans towards the pointer, in px. */
const MAGNET_PX = { x: 6, y: 4 };

/**
 * Pointer effects for a mouse or trackpad (off on touch and under reduced motion), from one
 * listener on the document, at most once a frame (theme.css, "Pointer effects"):
 * - `[data-magnetic]`: the element leans a little towards the pointer and springs back.
 * Only two custom properties per element are written; CSS does the drawing.
 */
export function usePointerEffects() {
  useEffect(() => {
    const fine = window.matchMedia('(hover: hover) and (pointer: fine)');
    let frame = 0;
    let last: PointerEvent | null = null;
    let magnet: HTMLElement | null = null;

    const release = () => {
      magnet?.style.removeProperty('--magnet-x');
      magnet?.style.removeProperty('--magnet-y');
      magnet = null;
    };

    const apply = () => {
      frame = 0;
      const e = last;
      if (!e || reducedMotion()) return release();
      const target = e.target instanceof Element ? e.target : null;

      const m = target?.closest<HTMLElement>('[data-magnetic]') ?? null;
      if (m !== magnet) release();
      if (m) {
        magnet = m;
        const r = m.getBoundingClientRect();
        const dx = (e.clientX - (r.left + r.width / 2)) / (r.width / 2);
        const dy = (e.clientY - (r.top + r.height / 2)) / (r.height / 2);
        m.style.setProperty('--magnet-x', `${(dx * MAGNET_PX.x).toFixed(2)}px`);
        m.style.setProperty('--magnet-y', `${(dy * MAGNET_PX.y).toFixed(2)}px`);
      }
    };

    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || !fine.matches) return;
      last = e;
      if (!frame) frame = requestAnimationFrame(apply);
    };
    const onLeave = () => release();

    document.addEventListener('pointermove', onMove, { passive: true });
    document.documentElement.addEventListener('pointerleave', onLeave);
    return () => {
      cancelAnimationFrame(frame);
      release();
      document.removeEventListener('pointermove', onMove);
      document.documentElement.removeEventListener('pointerleave', onLeave);
    };
  }, []);
}
