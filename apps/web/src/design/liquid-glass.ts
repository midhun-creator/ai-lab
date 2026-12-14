/*
 * AI LAB · Liquid Glass · lens + pointer light for .glass / .glass-dark / .glass-clear
 *
 * Lens: the backdrop bends near the edges like a thick convex pane. For each element this
 * paints a displacement map the size of the element (its rounded-rect shape, a band of
 * --glass-bezel px at the edge, strength --glass-refraction px), puts it in an SVG filter and
 * hands that to backdrop-filter through --glass-lens-url. Only Chromium draws SVG filters in
 * backdrop-filter, so other engines never get the url and keep blur + saturate.
 *
 * Pointer light: sets --mx / --my so the sheen's highlight follows the pointer.
 *
 *   const detach = liquidGlass(el);   // on mount
 *   detach();                          // on unmount
 *
 * React: useEffect(() => liquidGlass(ref.current!), []);
 */

type Options = { lens?: boolean; pointer?: boolean };

const SVG_NS = 'http://www.w3.org/2000/svg';
let host: SVGSVGElement | null = null;
const filters = new Map<string, { id: string; uses: number; node: SVGFilterElement }>();
const live = new Set<() => void>();
let rootWatcher: MutationObserver | null = null;
let seq = 0;

/** Chromium is the only engine that renders url() filters inside backdrop-filter. */
export function supportsLens(): boolean {
  if (typeof navigator === 'undefined' || typeof document === 'undefined') return false;
  const brands = (navigator as Navigator & { userAgentData?: { brands: { brand: string }[] } })
    .userAgentData?.brands;
  const chromium = brands
    ? brands.some((b) => b.brand === 'Chromium')
    : /\bChrome\/\d/.test(navigator.userAgent);
  return chromium && CSS.supports('backdrop-filter', 'url(#x) blur(1px)');
}

function prefersSolid(): boolean {
  return (
    (matchMedia('(prefers-reduced-transparency: reduce)').matches &&
      !('forceGlass' in document.documentElement.dataset)) ||
    document.documentElement.dataset.glass === 'off' ||
    document.documentElement.dataset.refract === 'off'
  );
}

/**
 * Displacement map for a rounded rect: R/G hold how far to sample sideways/down, 128 = none.
 * Inside the bezel the sample is pulled toward the centre along the edge's normal, strongest at
 * the edge and easing to zero at the bezel's inner side (a convex lens profile).
 */
function paintMap(w: number, h: number, r: number, bezel: number): string {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(w, h);
  const px = img.data;
    // Start every pixel at neutral (128,128,128,255: no shift), then only touch the bezel band.
    new Uint32Array(px.buffer).fill(0xff808080);
    // Rows clear of the top and bottom bands and corners hold the band only at either side.
    const m = Math.max(r, bezel);
  const hw = w / 2;
  const hh = h / 2;
  const ix = hw - r;
  const iy = hh - r;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
            if (y >= m && y < h - m && x >= bezel && x < w - bezel) {
                x = w - bezel - 1;
                continue;
            }
      const dx = x + 0.5 - hw;
      const dy = y + 0.5 - hh;
      const qx = Math.abs(dx) - ix;
      const qy = Math.abs(dy) - iy;
      // Signed distance to the rounded rect: negative inside.
      const sd = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
      const depth = -sd;

      let vx = 0;
      let vy = 0;
      if (depth >= 0 && depth < bezel) {
        let nx: number;
        let ny: number;
        if (qx > 0 && qy > 0) {
          const l = Math.hypot(qx, qy) || 1;
          nx = qx / l;
          ny = qy / l;
        } else if (qx > qy) {
          nx = 1;
          ny = 0;
        } else {
          nx = 0;
          ny = 1;
        }
        nx *= Math.sign(dx) || 1;
        ny *= Math.sign(dy) || 1;
        const t = 1 - depth / bezel; // 1 at the edge, 0 at the bezel's inner side
        const mag = t * t * (3 - 2 * t) * t; // smooth start, steep at the rim
        vx = -nx * mag;
        vy = -ny * mag;
      }

      const i = (y * w + x) * 4;
      px[i] = Math.round(128 + vx * 127);
      px[i + 1] = Math.round(128 + vy * 127);
      px[i + 2] = 128;
      px[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas.toDataURL();
}

function svgHost(): SVGSVGElement {
  if (host?.isConnected) return host;
  host = document.createElementNS(SVG_NS, 'svg');
  host.setAttribute('aria-hidden', 'true');
  host.setAttribute('width', '0');
  host.setAttribute('height', '0');
  host.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden;pointer-events:none';
  document.body.appendChild(host);
  return host;
}

/** One filter per size/shape/strength, shared by every element that matches it. */
function acquire(w: number, h: number, r: number, bezel: number, scale: number): string {
  const key = `${w}x${h}r${r}b${bezel}s${scale}`;
  const hit = filters.get(key);
  if (hit) {
    hit.uses++;
    return key;
  }
  const id = `lg-lens-${++seq}`;
  const f = document.createElementNS(SVG_NS, 'filter');
  f.id = id;
  f.setAttribute('x', '0');
  f.setAttribute('y', '0');
  f.setAttribute('width', String(w));
  f.setAttribute('height', String(h));
  f.setAttribute('filterUnits', 'userSpaceOnUse');
  f.setAttribute('color-interpolation-filters', 'sRGB');
  const map = document.createElementNS(SVG_NS, 'feImage');
  map.setAttribute('href', paintMap(w, h, r, bezel));
  map.setAttribute('x', '0');
  map.setAttribute('y', '0');
  map.setAttribute('width', String(w));
  map.setAttribute('height', String(h));
  map.setAttribute('preserveAspectRatio', 'none');
  map.setAttribute('result', 'map');
  const shift = document.createElementNS(SVG_NS, 'feDisplacementMap');
  shift.setAttribute('in', 'SourceGraphic');
  shift.setAttribute('in2', 'map');
  shift.setAttribute('scale', String(scale * 2)); // the map's ±0.5 range → ±scale px
  shift.setAttribute('xChannelSelector', 'R');
  shift.setAttribute('yChannelSelector', 'G');
  f.append(map, shift);
  svgHost().appendChild(f);
  filters.set(key, { id, uses: 1, node: f });
  return key;
}

function release(key: string | null) {
  if (!key) return;
  const f = filters.get(key);
  if (f && --f.uses <= 0) {
    f.node.remove();
    filters.delete(key);
  }
}

function watchRoot() {
  if (rootWatcher) return;
  // Level or refract changes on <html> change the strength tokens: refit every lens.
  rootWatcher = new MutationObserver(() => live.forEach((refit) => refit()));
  rootWatcher.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-glass', 'data-refract', 'data-force-glass'],
  });
}

function attachLens(el: HTMLElement): () => void {
  let key: string | null = null;
  let frame = 0;

  const refit = () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      const prev = key;
      key = null;
      const cs = getComputedStyle(el);
      const scale = parseFloat(cs.getPropertyValue('--_refraction')) || 0;
      const bezel = parseFloat(cs.getPropertyValue('--_bezel')) || 0;
      const w = Math.round(el.offsetWidth);
      const h = Math.round(el.offsetHeight);
      if (prefersSolid() || scale <= 0 || bezel <= 0 || w < 4 || h < 4) {
        el.style.removeProperty('--glass-lens-url');
        release(prev);
        return;
      }
      const raw = cs.borderTopLeftRadius;
      const r0 = raw.endsWith('%') ? (parseFloat(raw) / 100) * Math.min(w, h) : parseFloat(raw) || 0;
      const r = Math.min(r0, w / 2, h / 2);
      key = acquire(w, h, Math.round(r), Math.min(bezel, Math.min(w, h) / 2), scale);
      el.style.setProperty('--glass-lens-url', `url(#${filters.get(key)!.id})`);
      release(prev);
    });
  };

  let settle = 0;
    const onResize = () => {
        if (!key) return refit();
        clearTimeout(settle);
        settle = setTimeout(refit, 140);
    };
    const sizes = new ResizeObserver(onResize);
  sizes.observe(el);
  const solid = matchMedia('(prefers-reduced-transparency: reduce)');
  solid.addEventListener('change', refit);
  live.add(refit);
  watchRoot();
  refit();

  return () => {
    cancelAnimationFrame(frame);
    clearTimeout(settle);
    sizes.disconnect();
    solid.removeEventListener('change', refit);
    live.delete(refit);
    el.style.removeProperty('--glass-lens-url');
    release(key);
    key = null;
  };
}

function attachPointer(el: HTMLElement): () => void {
  // At most one style write per frame, however fast the pointer moves.
  let raf = 0;
  let px = 0;
  let py = 0;
  const move = (e: PointerEvent) => {
    if (e.pointerType === 'touch') return;
    px = e.clientX;
    py = e.clientY;
    if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      const b = el.getBoundingClientRect();
      el.style.setProperty('--mx', `${px - b.left}px`);
      el.style.setProperty('--my', `${py - b.top}px`);
    });
  };
  const leave = () => {
    el.style.removeProperty('--mx');
    el.style.removeProperty('--my');
  };
  el.addEventListener('pointermove', move);
  el.addEventListener('pointerleave', leave);
  return () => {
    el.removeEventListener('pointermove', move);
    el.removeEventListener('pointerleave', leave);
    leave();
  };
}

/** Lens (where supported) and pointer light for one glass element. Returns a cleanup. */
export function liquidGlass(el: HTMLElement, { lens = true, pointer = true }: Options = {}) {
  const off: (() => void)[] = [];
  if (lens && supportsLens()) off.push(attachLens(el));
  if (pointer && matchMedia('(hover: hover) and (pointer: fine)').matches) off.push(attachPointer(el));
  return () => off.forEach((f) => f());
}
