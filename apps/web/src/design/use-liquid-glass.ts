import { type Ref, type RefCallback, useCallback } from 'react';
import { liquidGlass } from './liquid-glass';

/**
 * Lens (where the browser supports it) and pointer light for a glass element (.glass,
 * .glass-dark, .glass-menu), as a callback ref: it attaches when the element mounts (also
 * inside portals that open later) and cleans up when it unmounts. Both parts skip themselves
 * where they don't apply (touch, Reduce transparency, glass off). Pass the component's own
 * `ref` prop as `forward` to keep it working.
 */
export function useLiquidGlass<T extends HTMLElement>(
  { lens = true, pointer = false }: { lens?: boolean; pointer?: boolean } = {},
  forward?: Ref<T>,
): RefCallback<T> {
  return useCallback(
    (el: T | null) => {
      if (typeof forward === 'function') forward(el);
      else if (forward) forward.current = el;
      if (!el) return;
      const detach = liquidGlass(el, { lens, pointer });
      return () => {
        detach();
        if (typeof forward === 'function') forward(null);
        else if (forward) forward.current = null;
      };
    },
    [lens, pointer, forward],
  );
}
