/**
 * Side-panel toggle: a soft rounded square with the panel edge on the left and a chevron.
 * Open, the chevron points left ("close the panel"); closed, it turns to point right ("open
 * it"). The chevron turns and the panel edge slides, so the icon moves with the panel.
 * For a right-hand panel it is mirrored: the edge on the right, the chevron pointing right.
 */
export function PanelToggleIcon({
  open,
  side = 'left',
  className,
}: {
  open: boolean;
  /** Which side of the screen the panel sits on; a right-hand panel gets the mirror image. */
  side?: 'left' | 'right';
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className={className}
      style={side === 'right' ? { transform: 'scaleX(-1)' } : undefined}
    >
      <rect x="3" y="3" width="18" height="18" rx="6" />
      {/* The panel edge: at its place when open, tucked towards the side when closed. */}
      <path
        d="M9 3.2v17.6"
        className="transition-transform duration-[var(--dur-element)] ease-[var(--ease-out)]"
        style={{ transform: open ? 'translateX(0)' : 'translateX(-2px)' }}
      />
      <path
        d="m15.5 15-3-3 3-3"
        className="transition-transform duration-[var(--dur-element)] ease-[var(--ease-out)]"
        style={{
          transformBox: 'fill-box',
          transformOrigin: 'center',
          transform: open ? 'rotate(0deg)' : 'rotate(180deg) translateX(-1px)',
        }}
      />
    </svg>
  );
}
