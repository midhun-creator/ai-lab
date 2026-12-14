import { type MotionScope, reducedMotion } from '@/design/motion';

/**
 * Sign-in feedback drawn with the password's own dots (DESIGN.md §7).
 *
 * - Wrong password: the dots fall out of the field one by one, bounce off the button, roll to
 *   the card's edge and fade away, leaving the field empty and ready to type in again.
 * - Right password: the dots slide together into the middle of the field and become a check.
 *
 * The dots are copies drawn in a fixed overlay; the real field is cleared or hidden as they
 * appear. Motion is precomputed (a small physics simulation for the fall) and played as
 * transform/opacity keyframes on the Web Animations API, inside the caller's MotionScope.
 */

export interface DotSlots {
  /** Centres relative to the field's top-left corner, last character last. */
  points: { x: number; y: number }[];
  size: number;
}

const MAX_DOTS = 24;

/** Where each masked character is drawn in the field right now (call before clearing it). */
export function measureDots(input: HTMLInputElement): DotSlots {
  const cs = getComputedStyle(input);
  const fontSize = parseFloat(cs.fontSize);
  const ctx = document.createElement('canvas').getContext('2d');
  let advance = fontSize * 0.58;
  if (ctx) {
    ctx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    advance = ctx.measureText('•').width || advance;
  }
  advance += parseFloat(cs.letterSpacing) || 0;
  const left = parseFloat(cs.borderLeftWidth) + parseFloat(cs.paddingLeft) - input.scrollLeft;
  const right = input.clientWidth - parseFloat(cs.paddingRight);
  const y = input.offsetHeight / 2;
  const points: { x: number; y: number }[] = [];
  for (let i = 0; i < input.value.length; i++) {
    const x = left + (i + 0.5) * advance;
    if (x > right) break;
    if (x > 0) points.push({ x, y });
  }
  return { points: points.slice(-MAX_DOTS), size: Math.max(5, Math.round(fontSize * 0.36)) };
}

function overlay(): HTMLElement {
  let layer = document.getElementById('motion-overlay');
  if (!layer) {
    layer = document.createElement('div');
    layer.id = 'motion-overlay';
    layer.setAttribute('aria-hidden', 'true');
    Object.assign(layer.style, {
      position: 'fixed',
      inset: '0',
      pointerEvents: 'none',
      zIndex: '60',
    });
    document.body.append(layer);
  }
  return layer;
}

function spawnDot(
  scope: MotionScope,
  x: number,
  y: number,
  size: number,
  className = 'motion-dot',
) {
  const el = document.createElement('span');
  el.className = className;
  Object.assign(el.style, {
    left: `${x - size / 2}px`,
    top: `${y - size / 2}px`,
    width: `${size}px`,
    height: `${size}px`,
  });
  overlay().append(el);
  return scope.own(el);
}

interface Surface {
  left: number;
  right: number;
  y: number;
}

/**
 * Drop the dots out of the field. `input` is measured again here, after the caller cleared it,
 * so a message appearing under the field (and moving it) can't misplace them.
 */
export function dropDots(
  scope: MotionScope,
  input: HTMLElement,
  slots: DotSlots,
  bounds: { ledge?: HTMLElement | null; card: HTMLElement },
) {
  if (reducedMotion() || !slots.points.length) return;
  const box = input.getBoundingClientRect();
  const card = bounds.card.getBoundingClientRect();
  const ledge = bounds.ledge?.getBoundingClientRect();
  const r = slots.size / 2;
  const surfaces: Surface[] = [];
  if (ledge) surfaces.push({ left: ledge.left + 10, right: ledge.right - 10, y: ledge.top });
  // The floor and walls sit a little outside the form column, so dots can roll off the
  // button's end, land beside it and bounce back before they fade.
  const walls = {
    left: Math.max(8, card.left - 24),
    right: Math.min(window.innerWidth - 8, card.right + 24),
  };
  const floor = Math.min(card.bottom - 14, window.innerHeight - 10);
  surfaces.push({ left: walls.left, right: walls.right, y: floor });

  const n = slots.points.length;
  slots.points.forEach((p, i) => {
    const x0 = box.left + p.x;
    const y0 = box.top + p.y;
    const frames = fall(x0, y0, r, surfaces, walls);
    const el = spawnDot(scope, x0, y0, slots.size);
    // The last character leaves first, like a backspace.
    scope.dispose(
      scope.animate(el, frames.keyframes, {
        duration: frames.duration,
        easing: 'linear',
        delay: (n - 1 - i) * 45,
      }),
      el,
    );
  });
}

/** A tiny 2D simulation: gravity, bounces on horizontal surfaces, rolling friction, walls. */
function fall(
  x0: number,
  y0: number,
  r: number,
  surfaces: Surface[],
  walls: { left: number; right: number },
) {
  const dt = 1 / 120;
  const g = 2600;
  const total = 2.4;
  const fade = 0.45;
  let x = x0;
  let y = y0;
  let vx = 170 + Math.random() * 150;
  let vy = -(70 + Math.random() * 130);
  const keyframes: Keyframe[] = [];
  for (let step = 0, t = 0; t <= total; step++, t += dt) {
    const prevBottom = y + r;
    vy += g * dt;
    x += vx * dt;
    y += vy * dt;
    let grounded = false;
    for (const s of surfaces) {
      if (vy >= 0 && prevBottom <= s.y + 0.5 && y + r >= s.y && x >= s.left && x <= s.right) {
        y = s.y - r;
        vy = Math.abs(vy) < 90 ? 0 : -vy * 0.42;
        grounded = true;
      }
    }
    if (grounded) vx *= 1 - 0.45 * dt;
    if (x + r > walls.right) {
      x = walls.right - r;
      vx = -Math.abs(vx) * 0.55;
    } else if (x - r < walls.left) {
      x = walls.left + r;
      vx = Math.abs(vx) * 0.55;
    }
    if (step % 2 === 0) {
      const opacity = t > total - fade ? Math.max(0, (total - t) / fade) : 1;
      keyframes.push({
        offset: t / total,
        transform: `translate(${(x - x0).toFixed(1)}px, ${(y - y0).toFixed(1)}px)`,
        opacity: +opacity.toFixed(3),
      });
    }
  }
  keyframes[keyframes.length - 1]!.offset = 1;
  return { keyframes, duration: total * 1000 };
}

/**
 * Slide the dots together into the field's centre and turn them into a check.
 * Resolves when the check has landed (immediately with reduced motion).
 */
export async function mergeDots(
  scope: MotionScope,
  input: HTMLElement,
  slots: DotSlots,
): Promise<HTMLElement | undefined> {
  const run = scope.token();
  const box = input.getBoundingClientRect();
  const cx = box.left + box.width / 2;
  const cy = box.top + box.height / 2;
  const n = slots.points.length;
  const moves = slots.points.map((p, i) => {
    const x = box.left + p.x;
    const y = box.top + p.y;
    const el = spawnDot(scope, x, y, slots.size);
    // Outer dots travel furthest, so they leave a touch earlier.
    const fromEdge = Math.min(i, n - 1 - i);
    return scope.dispose(
      scope.animate(
        el,
        [
          { transform: 'translate(0, 0) scale(1)', opacity: 1 },
          { transform: `translate(${cx - x}px, ${cy - y}px) scale(1.2)`, opacity: 1, offset: 0.85 },
          { transform: `translate(${cx - x}px, ${cy - y}px) scale(0.6)`, opacity: 0 },
        ],
        { duration: 'element', easing: 'in-out', delay: Math.max(0, 3 - fromEdge) * 25 },
      ),
      el,
    );
  });
  await Promise.all(moves.map((a) => a.finished.catch(() => undefined)));
  if (!run()) return undefined;

  const size = Math.round(box.height * 0.5);
  const seal = spawnDot(scope, cx, cy, size, 'motion-seal');
  seal.innerHTML =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M6 12.5l4 4L18 8.5" pathLength="1" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="1" stroke-dashoffset="1"/></svg>';
  // Stays until the scope is cancelled (the page unmounts), then goes with it.
  scope.animate(seal, { scale: [0.3, 1], opacity: [0, 1] }, { easing: 'spring-bouncy' });
  scope.animate(
    seal.querySelector('path')!,
    { strokeDashoffset: [1, 0] },
    { duration: 'element', easing: 'out', delay: 120 },
  );
  await scope.wait(600, { hold: true });
  return seal;
}
