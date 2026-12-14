import { type KeyboardEvent, type PointerEvent, useCallback, useState } from 'react';
import { cn } from '@/lib/utils';

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/**
 * A panel size in px that the user can drag, kept per browser (localStorage) so a layout you
 * set up stays the way you left it.
 */
export function usePanelSize(id: string, initial: number, min: number, max: number) {
  const key = `ailab.panel.${id}`;
  const [size, setSize] = useState(() => {
    const saved = Number(localStorage.getItem(key));
    return saved ? clamp(saved, min, max) : initial;
  });
  const set = useCallback(
    (v: number) => {
      const next = Math.round(v);
      setSize(next);
      localStorage.setItem(key, String(next));
    },
    [key],
  );
  const reset = useCallback(() => {
    setSize(initial);
    localStorage.removeItem(key);
  }, [initial, key]);
  return { size, set, reset, min, max };
}

/**
 * The bar between two panels. Drag it (mouse, pen or touch), use the arrow keys when it has
 * focus, or double-click it to go back to the default size.
 *
 * `axis="x"` sits between side-by-side panels, `axis="y"` between stacked ones. `invert` is for
 * a panel on the far side of the handle (the right or bottom one), which grows as the handle
 * moves towards the start.
 */
export function ResizeHandle({
  axis,
  label,
  panel,
  invert,
  maxFromParent,
  className,
}: {
  axis: 'x' | 'y';
  label: string;
  panel: ReturnType<typeof usePanelSize>;
  invert?: boolean;
  /** Keep at least this many px of the parent for the other panels while dragging. */
  maxFromParent?: number | (() => number);
  className?: string;
}) {
  const [dragging, setDragging] = useState(false);
  const sign = invert ? -1 : 1;

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    const start = axis === 'x' ? e.clientX : e.clientY;
    const from = panel.size;
    const parent = el.parentElement?.getBoundingClientRect();
    const roof =
      maxFromParent && parent
        ? Math.min(
            panel.max,
            (axis === 'x' ? parent.width : parent.height) -
              (typeof maxFromParent === 'function' ? maxFromParent() : maxFromParent),
          )
        : panel.max;
    setDragging(true);
    // The whole page shows the resize cursor and no text gets selected while dragging.
    const root = document.documentElement;
    root.style.cursor = axis === 'x' ? 'col-resize' : 'row-resize';
    root.style.userSelect = 'none';
    // Lets panels switch off their size animation while they follow the pointer.
    root.dataset.resizing = '';

    const move = (ev: globalThis.PointerEvent) => {
      const delta = ((axis === 'x' ? ev.clientX : ev.clientY) - start) * sign;
      panel.set(clamp(from + delta, panel.min, Math.max(panel.min, roof)));
    };
    const up = () => {
      setDragging(false);
      root.style.removeProperty('cursor');
      root.style.removeProperty('user-select');
      delete root.dataset.resizing;
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 64 : 16;
    const grow = axis === 'x' ? 'ArrowRight' : 'ArrowDown';
    const shrink = axis === 'x' ? 'ArrowLeft' : 'ArrowUp';
    let next: number | null = null;
    if (e.key === grow) next = panel.size + step * sign;
    else if (e.key === shrink) next = panel.size - step * sign;
    else if (e.key === 'Home') next = panel.min;
    else if (e.key === 'End') next = panel.max;
    else if (e.key === 'Enter') return panel.reset();
    if (next == null) return;
    e.preventDefault();
    panel.set(clamp(next, panel.min, panel.max));
  };

  return (
    <div
      role="separator"
      tabIndex={0}
      aria-label={label}
      aria-orientation={axis === 'x' ? 'vertical' : 'horizontal'}
      aria-valuenow={panel.size}
      aria-valuemin={panel.min}
      aria-valuemax={panel.max}
      title="Drag to resize · double-click to reset"
      onPointerDown={onPointerDown}
      onDoubleClick={panel.reset}
      onKeyDown={onKeyDown}
      data-dragging={dragging || undefined}
      className={cn(
        'group relative z-10 flex shrink-0 touch-none items-center justify-center outline-none',
        axis === 'x' ? 'w-3 cursor-col-resize' : 'h-3 cursor-row-resize',
        className,
      )}
    >
      {/* The grip: faint until you point at it, accent while you drag or it has focus. */}
      <span
        aria-hidden
        className={cn(
          'rounded-full bg-line-strong opacity-0 transition-[opacity,background-color,transform] duration-[var(--dur-micro)] group-hover:opacity-100 group-focus-visible:bg-accent group-focus-visible:opacity-100 group-data-[dragging]:bg-accent group-data-[dragging]:opacity-100',
          axis === 'x'
            ? 'h-10 w-1 group-data-[dragging]:scale-y-150'
            : 'h-1 w-10 group-data-[dragging]:scale-x-150',
        )}
      />
    </div>
  );
}
