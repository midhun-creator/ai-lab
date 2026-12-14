import { Link, useRouterState } from '@tanstack/react-router';
import type { LucideIcon } from 'lucide-react';
import { useEffect, useRef, type ReactNode } from 'react';
import { segmented } from '@/design/system';
import { cn } from '@/lib/utils';
import { SlidingIndicator } from './sliding-indicator';

export interface SectionTab {
  to: string;
  label: string;
  icon?: LucideIcon;
  /** Match this route only, not the routes below it. */
  exact?: boolean;
  /** A quiet number beside the label (how many notes …). */
  count?: number | null;
  /** A red number that needs attention (students at risk …). Hidden at 0. */
  alert?: number;
}

/**
 * Tabs between a page's sections, each a real route: linkable, and Back works. The one
 * motion for sections everywhere: the white pill glides to the tab you chose, and the
 * section below builds in from that side (theme.css, .section-panel). Wrap the outlet in
 * <SectionPanel>, and keep both in a layout route so the page is not rebuilt per tab.
 */
export function SectionTabs({
  tabs,
  label,
  params,
}: {
  tabs: readonly SectionTab[];
  label: string;
  params?: Record<string, string>;
}) {
  const nav = useRef<HTMLElement>(null);
  const path = useRouterState({ select: (s) => s.location.pathname });

  // On narrow screens the tabs scroll sideways: keep the current one in view.
  useEffect(() => {
    nav.current
      ?.querySelector('[aria-current="page"]')
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [path]);

  const enterFrom = (to: number) => {
    const links = [...(nav.current?.querySelectorAll('a') ?? [])];
    const from = links.findIndex((a) => a.dataset.status === 'active');
    if (to === from || from < 0) return;
    const root = document.documentElement;
    root.dataset.sectionDir = to > from ? 'forward' : 'back';
    window.setTimeout(() => delete root.dataset.sectionDir, 900);
  };

  return (
    <div className="-mx-1 overflow-x-auto px-1 [scrollbar-width:none]">
      <nav ref={nav} aria-label={label} className={segmented.track}>
        <SlidingIndicator
          active='[data-status="active"]'
          watch={path}
          className={segmented.indicator}
        />
        {tabs.map((t, i) => (
          <Link
            key={t.to}
            to={t.to}
            params={params as never}
            activeOptions={{ exact: t.exact ?? false }}
            // Switching sections keeps your place on the page; the header stays put.
            resetScroll={false}
            onClick={() => enterFrom(i)}
            className={cn(segmented.item, 'shrink-0 gap-2 whitespace-nowrap')}
            activeProps={{ className: segmented.active, 'aria-current': 'page' }}
          >
            {t.icon && <t.icon className="size-4" aria-hidden />}
            {t.label}
            {t.count != null && <span className="tabular text-ink-faint">{t.count}</span>}
            {!!t.alert && (
              <span className="grid h-5 min-w-5 place-items-center rounded-full bg-danger px-1.5 text-xs font-semibold text-primary-foreground">
                {t.alert}
              </span>
            )}
          </Link>
        ))}
      </nav>
    </div>
  );
}

/** The section under <SectionTabs>: builds in from the side of the tab you moved to. */
export function SectionPanel({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('section-panel min-w-0', className)}>{children}</div>;
}
