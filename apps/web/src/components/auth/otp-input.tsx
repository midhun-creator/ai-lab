import { forwardRef, useEffect, useRef, useState } from 'react';
import { type MotionScope, reducedMotion, settled, useMotionScope } from '@/design/motion';
import { cn } from '@/lib/utils';

/**
 * Where the code is in its life. The parent drives this from real requests:
 * `verifying` while the server checks the code, then `verified` or `rejected` from its answer.
 * The boxes play the matching choreography and report back through `onSettled`.
 */
export type OtpPhase = 'idle' | 'verifying' | 'verified' | 'rejected';

/**
 * A one-time-code field drawn as separate boxes. One real input sits on top (invisible), so
 * typing, deleting, pasting and the phone's "code from Messages/Mail" suggestion all just work.
 */
export const OtpInput = forwardRef<
  HTMLInputElement,
  {
    id: string;
    value: string;
    onChange: (value: string) => void;
    /** Called once all boxes are filled. */
    onComplete?: (value: string) => void;
    length?: number;
    /** Greyed out and unusable (an expired or locked code). */
    disabled?: boolean;
    invalid?: boolean;
    describedBy?: string;
    autoFocus?: boolean;
    phase?: OtpPhase;
    /** The `verified` / `rejected` choreography finished: safe to move on or clear the boxes. */
    onSettled?: (phase: 'verified' | 'rejected') => void;
  }
>(function OtpInput(
  {
    id,
    value,
    onChange,
    onComplete,
    length = 6,
    disabled,
    invalid,
    describedBy,
    autoFocus,
    phase = 'idle',
    onSettled,
  },
  ref,
) {
  const [focused, setFocused] = useState(false);
  const active = Math.min(value.length, length - 1);
  const stageRef = useRef<HTMLDivElement>(null);
  const scope = useMotionScope();
  const fold = useRef<Promise<boolean> | null>(null);
  const settle = useRef(onSettled);
  settle.current = onSettled;

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const parts = partsOf(stage);
    if (phase === 'verifying') {
      fold.current = foldIn(scope, parts);
    } else if (phase === 'verified') {
      const run = scope.token();
      void (async () => {
        // Let the fold land first, so the sequence always reads in order.
        if (fold.current && !(await fold.current)) return;
        await sealIn(scope, parts);
        if (run()) settle.current?.('verified');
      })();
    } else if (phase === 'rejected') {
      // Interrupt the fold wherever it is and spring back into a row.
      scope.cancel();
      fold.current = null;
      const run = scope.token();
      void (async () => {
        await unfold(scope, parts);
        if (run()) settle.current?.('rejected');
      })();
    } else {
      fold.current = null;
      reset(parts);
    }
  }, [phase, scope]);

  const busy = phase !== 'idle';

  return (
    <div ref={stageRef} className={cn('relative', disabled && 'opacity-50')}>
      <input
        ref={ref}
        id={id}
        value={value}
        onChange={(e) => {
          const next = e.target.value.replace(/\D/g, '').slice(0, length);
          onChange(next);
          if (next.length === length && next !== value) onComplete?.(next);
        }}
        onFocus={(e) => {
          setFocused(true);
          // Always type at the end, like a real code field.
          const end = e.currentTarget.value.length;
          e.currentTarget.setSelectionRange(end, end);
        }}
        onBlur={() => setFocused(false)}
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9]*"
        maxLength={length}
        spellCheck={false}
        autoFocus={autoFocus}
        disabled={disabled || busy}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        className="absolute inset-0 z-10 w-full cursor-text bg-transparent text-base text-transparent caret-transparent outline-none selection:bg-transparent disabled:cursor-not-allowed"
      />
      <div data-otp-row className="grid grid-cols-6 gap-2 sm:gap-2.5" aria-hidden>
        {Array.from({ length }, (_, i) => {
          const char = value[i];
          const isActive = focused && !disabled && !busy && i === active;
          return (
            <div
              key={i}
              data-otp-box
              style={{ '--i': i } as React.CSSProperties}
              className={cn(
                'relative grid h-14 place-items-center rounded-input border bg-surface text-2xl font-semibold tabular text-ink transition-[border-color,box-shadow] duration-[var(--dur-micro)] sm:h-16',
                invalid
                  ? 'border-danger ring-[3px] ring-danger-soft'
                  : isActive
                    ? 'border-accent ring-[3px] ring-accent-soft'
                    : char
                      ? 'border-line-strong'
                      : 'border-line',
              )}
            >
              <span className="otp-beam" />
              {char ? (
                <span key={char + i} data-otp-digit className="otp-digit">
                  {char}
                </span>
              ) : isActive ? (
                <span className="otp-caret" />
              ) : null}
            </div>
          );
        })}
      </div>
      {/* Wires, seal and particles are drawn over the row; the scripts below place them. */}
      <div data-otp-wires className="pointer-events-none absolute left-1/2 top-1/2" aria-hidden />
      <div
        data-otp-seal
        className="pointer-events-none absolute left-1/2 top-1/2 grid size-16 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-tile border-2 border-success bg-surface text-success opacity-0"
        aria-hidden
      >
        <span data-otp-halo className="absolute -inset-5 rounded-card border-2 border-success" />
        <svg viewBox="0 0 24 24" className="size-7" fill="none" stroke="currentColor">
          <path
            data-otp-check
            d="M5 12.5l4.5 4.5L19 7.5"
            pathLength={1}
            strokeWidth={2.6}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray={1}
            strokeDashoffset={1}
          />
        </svg>
      </div>
      <div data-otp-burst className="pointer-events-none absolute left-1/2 top-1/2" aria-hidden />
    </div>
  );
});

/* ───────────────────────── Choreography ─────────────────────────
 * All movement is transform/opacity on the Web Animations API, run through the component's
 * MotionScope: unmounting, or a new phase, cancels whatever is in flight.
 */

interface Parts {
  stage: HTMLElement;
  boxes: HTMLElement[];
  digits: () => HTMLElement[];
  wires: HTMLElement;
  seal: HTMLElement;
  halo: HTMLElement;
  check: SVGPathElement;
  burst: HTMLElement;
}

function partsOf(stage: HTMLElement): Parts {
  const q = <T extends Element>(sel: string) => stage.querySelector<T>(sel)!;
  return {
    stage,
    boxes: [...stage.querySelectorAll<HTMLElement>('[data-otp-box]')],
    digits: () => [...stage.querySelectorAll<HTMLElement>('[data-otp-digit]')],
    wires: q('[data-otp-wires]'),
    seal: q('[data-otp-seal]'),
    halo: q('[data-otp-halo]'),
    check: q<SVGPathElement>('[data-otp-check]'),
    burst: q('[data-otp-burst]'),
  };
}

/** Grid the row folds into: pairs of boxes stack into columns (1 over 2, 3 over 4, …). */
const GRID_SCALE = 0.78;

type Layout = ReturnType<typeof measure>;
/** Measured at rest when the fold starts; later steps reuse it (boxes are transformed by then). */
const layouts = new WeakMap<HTMLElement, Layout>();

function layout(p: Parts): Layout {
  let l = layouts.get(p.stage);
  if (!l) {
    l = measure(p);
    layouts.set(p.stage, l);
  }
  return l;
}

function measure(p: Parts) {
  const s = p.stage.getBoundingClientRect();
  const cx = s.left + s.width / 2;
  const cy = s.top + s.height / 2;
  const first = p.boxes[0]!.getBoundingClientRect();
  const w = first.width * GRID_SCALE;
  const h = first.height * GRID_SCALE;
  const cols = Math.ceil(p.boxes.length / 2);
  const gx = Math.max(18, w * 0.5);
  const gy = 14;
  const cells = p.boxes.map((box, i) => {
    const r = box.getBoundingClientRect();
    const col = Math.floor(i / 2);
    const row = i % 2;
    const x = (col - (cols - 1) / 2) * (w + gx);
    const y = (row - 0.5) * (h + gy);
    return {
      box,
      col,
      row,
      x,
      y,
      dx: x - (r.left + r.width / 2 - cx),
      dy: y - (r.top + r.height / 2 - cy),
    };
  });
  return { cells, w, h, gx, gy, cols };
}

function reset(p: Parts) {
  layouts.delete(p.stage);
  for (const el of [...p.boxes, p.seal, p.halo, p.check]) {
    for (const a of el.getAnimations()) a.cancel();
  }
  p.stage.removeAttribute('data-otp-beam');
  p.wires.replaceChildren();
  p.burst.replaceChildren();
}

const at = (x: number, y: number, scale = 1, rotate = 0) =>
  `translate(${x}px, ${y}px) scale(${scale}) rotate(${rotate}deg)`;

/** Resolves `true` once folded and wired, `false` if interrupted. */
async function foldIn(scope: MotionScope, p: Parts): Promise<boolean> {
  reset(p);
  const run = scope.token();
  const { cells, w, h, gx, gy, cols } = layout(p);

  // 1. Each second box hops down under its partner, with a little wiggle; the columns only
  //    travel part of the way, so step 2 reads as the grid spreading out.
  const hop = cells.map(({ box, row, col, dx, dy }) => {
    const partner = cells[col * 2]!;
    const x = dx - 0.6 * partner.dx;
    return scope.animate(
      box,
      [
        { transform: at(0, 0) },
        { transform: at(x * 0.55, row ? -12 : -4, 0.92, row ? 7 : -3), offset: 0.4 },
        { transform: at(x, dy, 0.84, row ? -2 : 1) },
      ],
      { duration: 'element', easing: 'out', delay: col * 40 },
    );
  });
  await settled(hop);
  if (!run()) return false;

  // 2. Columns spread into the grid and settle on a spring.
  for (const { box, dx, dy, col } of cells) {
    scope.animate(
      box,
      [{ transform: getComputedStyle(box).transform }, { transform: at(dx, dy, GRID_SCALE) }],
      { easing: 'spring-snappy', delay: col * 30 },
    );
  }
  if (!(await scope.wait(260))) return false;

  // 3. Wires draw from box to box like a circuit, then the beams start to run.
  const wires: { x: number; y: number; len: number; vertical: boolean }[] = [];
  const colX = (c: number) => (c - (cols - 1) / 2) * (w + gx);
  for (let c = 0; c < cols; c++) {
    wires.push({ x: colX(c), y: 0, len: gy, vertical: true });
    if (c < cols - 1) {
      const mid = colX(c) + (w + gx) / 2;
      wires.push({ x: mid, y: -(h + gy) / 2, len: gx, vertical: false });
      wires.push({ x: mid, y: (h + gy) / 2, len: gx, vertical: false });
    }
  }
  const drawn = wires.map((wire, i) => {
    const el = document.createElement('span');
    el.className = 'otp-wire';
    const thick = 2;
    Object.assign(el.style, {
      width: `${wire.vertical ? thick : wire.len}px`,
      height: `${wire.vertical ? wire.len : thick}px`,
      left: `${wire.x - (wire.vertical ? thick : wire.len) / 2}px`,
      top: `${wire.y - (wire.vertical ? wire.len : thick) / 2}px`,
      transformOrigin: wire.vertical ? '50% 0' : '0 50%',
    });
    p.wires.append(el);
    return scope.animate(
      el,
      { scale: wire.vertical ? ['1 0', '1 1'] : ['0 1', '1 1'] },
      { duration: 'quick', easing: 'out', delay: i * 55 },
    );
  });
  await settled(drawn);
  if (!run()) return false;
  p.stage.dataset.otpBeam = 'on';
  return true;
}

/** Back into a row from wherever the fold got to, then a short shake. */
async function unfold(scope: MotionScope, p: Parts) {
  p.stage.removeAttribute('data-otp-beam');
  for (const el of p.wires.children) {
    scope.animate(el, { opacity: [1, 0] }, { duration: 'exit', easing: 'in' });
  }
  const back = p.boxes.map((box) => {
    const from = getComputedStyle(box).transform;
    for (const a of box.getAnimations()) a.cancel();
    return scope.animate(
      box,
      [{ transform: from === 'none' ? at(0, 0) : from }, { transform: at(0, 0) }],
      {
        easing: 'spring-snappy',
      },
    );
  });
  await settled(back);
  p.wires.replaceChildren();
  const row = p.stage.querySelector<HTMLElement>('[data-otp-row]')!;
  await settled(
    scope.animate(
      row,
      { translate: ['0 0', '-6px 0', '5px 0', '-3px 0', '2px 0', '0 0'] },
      { duration: 'enter', easing: 'out' },
    ),
  );
  for (const box of p.boxes) for (const a of box.getAnimations()) a.cancel();
  for (const a of row.getAnimations()) a.cancel();
}

/** Digits fade, the grid collapses into one box, and it turns into a check with a burst. */
async function sealIn(scope: MotionScope, p: Parts) {
  const run = scope.token();
  p.stage.removeAttribute('data-otp-beam');
  for (const d of p.digits()) {
    scope.animate(d, { opacity: [1, 0] }, { duration: 'exit', easing: 'in', fill: 'forwards' });
  }
  for (const el of p.wires.children) {
    scope.animate(el, { opacity: [1, 0] }, { duration: 'exit', easing: 'in' });
  }
  if (!(await scope.wait(120))) return;

  // Everyone heads for the centre (dx - x is the box's offset from the stage centre at rest).
  const { cells } = layout(p);
  const collapse = cells.map(({ box, dx, dy, x, y }, i) =>
    scope.animate(
      box,
      [
        { transform: getComputedStyle(box).transform, opacity: 1 },
        { transform: at(dx - x, dy - y, 0.5), opacity: 0 },
      ],
      { duration: 'element', easing: 'in', delay: i * 12 },
    ),
  );
  await settled(collapse);
  if (!run()) return;

  scope.animate(p.seal, { opacity: [0, 1], scale: [0.4, 1] }, { easing: 'spring-bouncy' });
  scope.animate(
    p.halo,
    { opacity: [0.7, 0], scale: [0.7, 1.15] },
    { duration: 'slow', easing: 'out' },
  );
  scope.animate(
    p.check,
    { strokeDashoffset: [1, 0] },
    { duration: 'element', easing: 'out', delay: 140 },
  );
  burst(scope, p.burst);
  await scope.wait(900, { hold: true });
}

/** A burst of confetti-like squares and dots from the centre. Skipped when motion is reduced. */
function burst(scope: MotionScope, layer: HTMLElement) {
  if (reducedMotion()) return;
  const count = 26;
  for (let i = 0; i < count; i++) {
    const el = document.createElement('span');
    el.className = 'otp-particle';
    const size = 3 + Math.random() * 5;
    Object.assign(el.style, {
      width: `${size}px`,
      height: `${size}px`,
      marginLeft: `${-size / 2}px`,
      marginTop: `${-size / 2}px`,
      borderRadius: Math.random() < 0.5 ? '50%' : '1.5px',
    });
    layer.append(scope.own(el));
    const angle = (i / count) * Math.PI * 2 + Math.random() * 0.4;
    const dist = 46 + Math.random() * 64;
    const x = Math.cos(angle) * dist;
    const y = Math.sin(angle) * dist;
    const spin = (Math.random() - 0.5) * 360;
    const a = scope.animate(
      el,
      [
        { transform: at(0, 0, 0.4, 0), opacity: 1 },
        { transform: at(x * 0.8, y * 0.8, 1, spin * 0.7), opacity: 1, offset: 0.45 },
        { transform: at(x, y + 10, 0.6, spin), opacity: 0 },
      ],
      { duration: 700 + Math.random() * 400, easing: 'out', delay: Math.random() * 80 },
    );
    scope.dispose(a, el);
  }
}
