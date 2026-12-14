import { cn } from '@/lib/utils';

/**
 * The AI LAB mark: a burst of rays around a lab "node". Every fourth ray ends in a
 * small circle, like a neuron. It takes the accent colour (currentColor) and can draw
 * itself ray by ray (`draw`) and turn slowly while idle (`idle`). DESIGN.md §9.1.
 */
const RAYS = Array.from({ length: 24 }, (_, i) => {
  const angle = (i / 24) * Math.PI * 2 - Math.PI / 2;
  const long = i % 2 === 0;
  const node = i % 4 === 0;
  const r1 = 15;
  const r2 = node ? 40 : long ? 46 : 36;
  return {
    i,
    node,
    x1: 50 + Math.cos(angle) * r1,
    y1: 50 + Math.sin(angle) * r1,
    x2: 50 + Math.cos(angle) * r2,
    y2: 50 + Math.sin(angle) * r2,
    nx: 50 + Math.cos(angle) * 45.5,
    ny: 50 + Math.sin(angle) * 45.5,
  };
});

export function LogoMark({
  className,
  draw = false,
  idle = false,
}: {
  className?: string;
  draw?: boolean;
  idle?: boolean;
}) {
  return (
    <svg
      viewBox="0 0 100 100"
      className={cn('size-10 text-accent', draw && 'logo-draw', className)}
      aria-hidden
    >
      <g className={cn(idle && 'logo-idle')} style={{ transformBox: 'view-box' }}>
        {RAYS.map((r) => (
          <g key={r.i} style={{ ['--ray' as string]: r.i }}>
            <line
              className="ray"
              pathLength={1}
              x1={r.x1}
              y1={r.y1}
              x2={r.x2}
              y2={r.y2}
              stroke="currentColor"
              strokeWidth={4.2}
              strokeLinecap="round"
            />
            {r.node && (
              <circle
                className="ray"
                pathLength={1}
                cx={r.nx}
                cy={r.ny}
                r={3.6}
                fill="currentColor"
                stroke="currentColor"
                strokeWidth={0.1}
              />
            )}
          </g>
        ))}
        <circle cx={50} cy={50} r={6.5} fill="none" stroke="currentColor" strokeWidth={3} />
      </g>
    </svg>
  );
}

export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn('flex items-center gap-2.5', className)}>
      <LogoMark className="size-9" />
      <span className="text-2xl font-semibold tracking-tight">AI LAB</span>
    </span>
  );
}
