import { Check, Inbox, TriangleAlert } from 'lucide-react';
import { useEffect, useId, useRef } from 'react';
import { reducedMotion } from '@/design/motion';
import { text } from '@/design/system';
import { formatBytes } from '@/lib/files';
import { cn } from '@/lib/utils';

export type UploadFlowState = 'ready' | 'uploading' | 'saving' | 'done' | 'failed';

/** The liquid channel, from the file's resting place (left) to the submission tray (right). */
const CHANNEL = 'M 52 104 C 124 104, 146 44, 212 50 S 300 100, 344 78';
const TRAY = { x: 352, y: 76, r: 28 };

/**
 * Where along the channel each state rests. Upload progress fills most of it; the last stretch
 * waits for the server, and the file only drops into the tray once the server has confirmed:
 * success is never shown early.
 */
function targetOf(state: UploadFlowState, progress: number) {
  if (state === 'uploading') return Math.min(1, Math.max(0, progress)) * 0.86;
  if (state === 'saving') return 0.93;
  if (state === 'done') return 1;
  return 0; // ready, failed: the file is (back) at the start
}

/**
 * A PDF on its way in. The file rides a smooth channel that fills like liquid as the real
 * upload progresses, waits at the mouth of the tray while the server checks it, then drops in
 * and the tray turns into a check. On failure the liquid drains and the file slides back.
 *
 * Position is driven from script (one damped follow, written straight to the SVG, no React
 * renders per frame) so it glides between progress events; CSS adds the flowing highlights
 * and the bob. Under reduced motion the file jumps to each resting place and nothing loops.
 */
export function PdfUploadFlow({
  file,
  state,
  progress = 0,
  status,
  className,
}: {
  file: { name: string; size: number };
  state: UploadFlowState;
  /** 0…1, from the upload itself. */
  progress?: number;
  /** Announced to screen readers; shown under the channel. */
  status?: string;
  className?: string;
}) {
  const uid = useId().replace(/:/g, '');
  const channel = useRef<SVGPathElement>(null);
  const fill = useRef<SVGPathElement>(null);
  const flowMask = useRef<SVGPathElement>(null);
  const head = useRef<SVGCircleElement>(null);
  const chip = useRef<SVGGElement>(null);
  const shown = useRef(0);
  const target = targetOf(state, progress);
  const want = useRef(target);
  want.current = target;

  useEffect(() => {
    const path = channel.current;
    if (!path) return;
    const length = path.getTotalLength();
    let frame = 0;
    let last = performance.now();

    const draw = (s: number) => {
      const off = String(1 - s);
      fill.current?.setAttribute('stroke-dashoffset', off);
      flowMask.current?.setAttribute('stroke-dashoffset', off);
      const p = path.getPointAtLength(length * s);
      const q = path.getPointAtLength(Math.min(length, length * s + 2));
      const tilt = (Math.atan2(q.y - p.y, q.x - p.x) * 180) / Math.PI;
      // Near the tray the file shrinks and fades as it drops in.
      const sink = Math.max(0, (s - 0.9) / 0.1);
      const scale = 1 - sink * 0.65;
      chip.current?.setAttribute(
        'transform',
        `translate(${p.x} ${p.y - 6}) rotate(${tilt * 0.35}) scale(${scale})`,
      );
      chip.current?.setAttribute(
        'opacity',
        String(Math.max(0, 1 - Math.max(0, (s - 0.94) / 0.04))),
      );
      head.current?.setAttribute('cx', String(p.x));
      head.current?.setAttribute('cy', String(p.y));
      head.current?.setAttribute('opacity', s > 0.01 && s < 0.99 ? '1' : '0');
    };

    const tick = (now: number) => {
      const dt = Math.min(64, now - last);
      last = now;
      const goal = want.current;
      if (reducedMotion()) shown.current = goal;
      else shown.current += (goal - shown.current) * (1 - Math.exp(-dt / 190));
      if (Math.abs(goal - shown.current) < 0.0008) shown.current = goal;
      draw(shown.current);
      if (shown.current !== goal) frame = requestAnimationFrame(tick);
      else frame = 0;
    };
    draw(shown.current);
    const kick = () => {
      if (!frame) {
        last = performance.now();
        frame = requestAnimationFrame(tick);
      }
    };
    kick();
    // Progress arrives in bursts; each change restarts the follow if it had settled.
    const id = window.setInterval(() => want.current !== shown.current && kick(), 100);
    return () => {
      cancelAnimationFrame(frame);
      window.clearInterval(id);
    };
  }, []);

  const moving = state === 'uploading' || state === 'saving';
  const done = state === 'done';
  const failed = state === 'failed';

  return (
    <div
      className={cn('rounded-tile border border-line-soft bg-shell/40 px-4 pt-3 pb-4', className)}
    >
      <svg viewBox="0 0 400 150" className="block h-auto w-full" aria-hidden>
        <defs>
          <mask id={`flow-${uid}`} maskUnits="userSpaceOnUse">
            <path
              ref={flowMask}
              d={CHANNEL}
              pathLength={1}
              fill="none"
              stroke="white"
              strokeWidth={14}
              strokeLinecap="round"
              strokeDasharray="1 1"
              strokeDashoffset={1}
            />
          </mask>
        </defs>

        {/* The empty channel. */}
        <path
          ref={channel}
          d={CHANNEL}
          fill="none"
          stroke="var(--color-line-soft)"
          strokeWidth={12}
          strokeLinecap="round"
        />
        {/* The liquid: fills to the file's position, then turns green once it's in. */}
        <path
          ref={fill}
          d={CHANNEL}
          pathLength={1}
          fill="none"
          stroke={
            done ? 'var(--color-success)' : failed ? 'var(--color-danger)' : 'var(--color-accent)'
          }
          strokeWidth={10}
          strokeLinecap="round"
          strokeDasharray="1 1"
          strokeDashoffset={1}
          className="transition-[stroke] duration-[var(--dur-element)]"
        />
        {/* Highlights flowing through the filled part. */}
        <g mask={`url(#flow-${uid})`} opacity={moving ? 0.55 : 0}>
          <path
            d={CHANNEL}
            pathLength={1}
            fill="none"
            stroke="var(--color-surface)"
            strokeWidth={3}
            strokeLinecap="round"
            strokeDasharray="0.03 0.09"
            className={cn(moving && 'animate-pdf-flow')}
          />
        </g>
        {/* The leading drop of the liquid. */}
        <circle
          ref={head}
          r={7}
          fill={failed ? 'var(--color-danger)' : 'var(--color-accent)'}
          opacity={0}
        />

        {/* The submission tray. */}
        <g>
          {state === 'saving' && (
            <circle
              cx={TRAY.x}
              cy={TRAY.y}
              r={TRAY.r + 6}
              fill="var(--color-accent-soft)"
              className="animate-pdf-breathe"
            />
          )}
          <circle
            cx={TRAY.x}
            cy={TRAY.y}
            r={TRAY.r}
            fill={done ? 'var(--color-success)' : 'var(--color-surface)'}
            stroke={done ? 'var(--color-success)' : 'var(--color-line)'}
            strokeWidth={1.5}
            className="transition-[fill,stroke] delay-150 duration-[var(--dur-element)]"
          />
          {done ? (
            <g key="check" className="svg-pop-in [animation-delay:240ms]">
              <Check
                x={TRAY.x - 13}
                y={TRAY.y - 13}
                width={26}
                height={26}
                strokeWidth={2.75}
                color="var(--color-surface)"
              />
            </g>
          ) : (
            <Inbox
              x={TRAY.x - 12}
              y={TRAY.y - 12}
              width={24}
              height={24}
              color="var(--color-ink-muted)"
            />
          )}
        </g>

        {/* The file. Outer group: position on the channel (script). Inner: arrive, bob, shake. */}
        <g ref={chip} transform="translate(52 98)">
          <g key={failed ? 'failed' : 'ok'} className={failed ? 'svg-shake' : 'animate-pdf-arrive'}>
            <g className={cn(moving && 'animate-pdf-bob')}>
              <path
                d="M -15 -20 h 20 l 10 10 v 30 a 3 3 0 0 1 -3 3 h -24 a 3 3 0 0 1 -3 -3 v -37 a 3 3 0 0 1 3 -3 z"
                fill="var(--color-surface)"
                stroke={failed ? 'var(--color-danger)' : 'var(--color-ink)'}
                strokeWidth={1.5}
                strokeLinejoin="round"
              />
              <path
                d="M 5 -20 v 7 a 3 3 0 0 0 3 3 h 7"
                fill="none"
                stroke={failed ? 'var(--color-danger)' : 'var(--color-ink)'}
                strokeWidth={1.5}
                strokeLinejoin="round"
              />
              <rect
                x={-13}
                y={2}
                width={22}
                height={11}
                rx={2.5}
                fill={failed ? 'var(--color-danger)' : 'var(--color-accent)'}
              />
              <text
                x={-2}
                y={10.5}
                textAnchor="middle"
                fontSize={7.5}
                fontWeight={700}
                fill="var(--color-surface)"
                letterSpacing={0.4}
              >
                PDF
              </text>
            </g>
          </g>
        </g>

        {failed && (
          <g className="svg-pop-in">
            <TriangleAlert x={42} y={42} width={20} height={20} color="var(--color-danger)" />
          </g>
        )}
      </svg>

      <div className="mt-1 flex items-baseline justify-between gap-3">
        <span className={cn(text.bodyStrong, 'truncate')}>{file.name}</span>
        <span className={cn(text.meta, 'shrink-0 tabular')}>{formatBytes(file.size)}</span>
      </div>
      <p
        className={cn(text.meta, 'mt-0.5', failed && 'text-danger', done && 'text-success')}
        aria-live="polite"
      >
        {status}
      </p>
    </div>
  );
}
