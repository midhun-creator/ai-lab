#!/usr/bin/env node
/**
 * Generates the spring easing tokens in src/design/theme.css.
 *
 * A damped spring (stiffness k, damping c, mass m) is simulated from 0 to 1 and sampled into a
 * CSS `linear()` easing, which CSS transitions, keyframes and the Web Animations API all accept.
 * That gives real spring motion (overshoot and settle) with no animation library.
 *
 *   node scripts/springs.mjs        → prints the CSS custom properties to paste into theme.css
 */

export const SPRINGS = {
  /** UI movement: pills, boxes, panels sliding into place. A hint of overshoot. */
  snappy: { stiffness: 380, damping: 30, mass: 1 },
  /** Things that pop: badges, check marks, success seals. Visible bounce. */
  bouncy: { stiffness: 300, damping: 15, mass: 1 },
  /** Large surfaces: drawers, sheets. No overshoot. */
  gentle: { stiffness: 190, damping: 27, mass: 1 },
};

export function spring({ stiffness, damping, mass }, { step = 1 / 120, rest = 0.001 } = {}) {
  let x = 0;
  let v = 0;
  const xs = [0];
  let t = 0;
  let still = 0;
  // Semi-implicit Euler at 120 Hz until the spring has been at rest for 1/10 s.
  while (t < 3) {
    const a = (-stiffness * (x - 1) - damping * v) / mass;
    v += a * step;
    x += v * step;
    t += step;
    xs.push(x);
    still = Math.abs(x - 1) < rest && Math.abs(v) < rest * 10 ? still + 1 : 0;
    if (still > 12) break;
  }
  xs[xs.length - 1] = 1;
  // Keep every 3rd sample (40 Hz) – plenty for a smooth curve, short enough for CSS.
  const pts = xs.filter((_, i) => i % 3 === 0 || i === xs.length - 1);
  const easing = `linear(${pts.map((p) => +p.toFixed(3)).join(', ')})`;
  return { easing, duration: Math.round(t * 1000) };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  for (const [name, cfg] of Object.entries(SPRINGS)) {
    const { easing, duration } = spring(cfg);
    console.log(
      `  /* spring ${name}: stiffness ${cfg.stiffness}, damping ${cfg.damping}, mass ${cfg.mass} */`,
    );
    console.log(`  --spring-${name}: ${easing};`);
    console.log(`  --dur-spring-${name}: ${duration}ms;`);
  }
}
