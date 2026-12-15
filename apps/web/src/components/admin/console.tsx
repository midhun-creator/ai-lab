import { useQuery } from '@tanstack/react-query';
import { Link, useRouterState } from '@tanstack/react-router';
import {
  Building2,
  CalendarRange,
  ChevronRight,
  KeyRound,
  Landmark,
  LayoutDashboard,
  type LucideIcon,
  ScrollText,
  Search,
  ServerCog,
  UsersRound,
  Wrench,
} from 'lucide-react';
import { Fragment, type ComponentProps, type ReactNode, useContext } from 'react';
import { createPortal } from 'react-dom';
import { TitleSlotContext } from '@/components/shell/page-header';
import { Button } from '@/components/ui/button';
import { Dialog, DialogActions, DialogContent } from '@/components/ui/dialog';
import { adminConsole as c, statusTone, table, text, type Tone } from '@/design/system';
import { adminQueries, useAdminRole } from '@/lib/admin';
import { cn } from '@/lib/utils';
import { UserAvatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';

/* ───────────── the index of sections ───────────── */

interface Entry {
  to: string;
  label: string;
  icon: LucideIcon;
  exact?: boolean;
  /** Institution admins only. */
  institution?: boolean;
  count?: (o: NonNullable<ReturnType<typeof useOverview>['data']>) => number | null;
}

export const CONSOLE: { group: string; items: Entry[] }[] = [
  {
    group: 'Run',
    items: [{ to: '/admin', label: 'Overview', icon: LayoutDashboard, exact: true }],
  },
  {
    group: 'Academics',
    items: [
      {
        to: '/admin/departments',
        label: 'Departments',
        icon: Building2,
        count: (o) => o.counts.departments,
      },
      {
        to: '/admin/structure',
        label: 'Academic structure',
        icon: CalendarRange,
        count: (o) => o.counts.batches,
      },
      {
        to: '/admin/teaching',
        label: 'Courses and teaching',
        icon: Landmark,
        count: (o) => o.counts.courses,
      },
    ],
  },
  {
    group: 'People',
    items: [
      {
        to: '/admin/people',
        label: 'People',
        icon: UsersRound,
        count: (o) => o.counts.students + o.counts.teachers + o.counts.admins,
      },
      { to: '/admin/access', label: 'Access and roles', icon: KeyRound },
    ],
  },
  {
    group: 'Oversight',
    items: [
      { to: '/admin/audit', label: 'Audit log', icon: ScrollText },
      { to: '/admin/system', label: 'System', icon: ServerCog, institution: true },
      { to: '/admin/institution', label: 'Institution', icon: Wrench },
    ],
  },
];

const useOverview = () => useQuery(adminQueries.overview());

function useEntries() {
  const role = useAdminRole();
  return CONSOLE.map((g) => ({
    ...g,
    items: g.items.filter((i) => !i.institution || role.institution),
  }));
}

function isActive(path: string, e: Entry) {
  return e.exact
    ? path === e.to || path === `${e.to}/`
    : path === e.to || path.startsWith(`${e.to}/`);
}

/** The console's own navigation: a column beside the work from xl, a row of chips below. */
export function ConsoleIndex() {
  const path = useRouterState({ select: (s) => s.location.pathname });
  const o = useOverview().data;
  const groups = useEntries();
  return (
    <>
      <nav aria-label="Admin console" className={cn(c.index, 'hidden xl:block')}>
        {groups.map((g) => (
          <Fragment key={g.group}>
            <p className={c.indexGroup}>{g.group}</p>
            <ul>
              {g.items.map((e) => {
                const on = isActive(path, e);
                const n = o && e.count ? e.count(o) : null;
                return (
                  <li key={e.to}>
                    <Link
                      to={e.to}
                      aria-current={on ? 'page' : undefined}
                      className={cn(c.indexItem, on && c.indexActive)}
                    >
                      {on && <span aria-hidden className={c.indexMark} />}
                      <e.icon aria-hidden strokeWidth={1.75} />
                      <span className="truncate">{e.label}</span>
                      {n !== null && <span className={c.indexCount}>{n}</span>}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </Fragment>
        ))}
      </nav>
      <nav aria-label="Admin console" className={cn(c.strip, 'xl:hidden')}>
        {groups
          .flatMap((g) => g.items)
          .map((e) => {
            const on = isActive(path, e);
            return (
              <Link
                key={e.to}
                to={e.to}
                aria-current={on ? 'page' : undefined}
                className={cn(c.chip, on && c.chipActive)}
              >
                <e.icon aria-hidden strokeWidth={1.75} />
                {e.label}
              </Link>
            );
          })}
      </nav>
    </>
  );
}

/* ───────────── header ───────────── */

/**
 * The console's header, in the shell's title row: a trail, a compact title and the
 * live facts every admin page shares (scope, current term, health, maintenance).
 */
export function ConsoleHeader({
  title,
  trail = [],
  actions,
}: {
  title: ReactNode;
  trail?: { label: string; to?: string; params?: Record<string, string> }[];
  actions?: ReactNode;
}) {
  const slot = useContext(TitleSlotContext);
  const o = useOverview().data;
  const content = (
    <div className="animate-enter min-w-0">
      <div className={c.crumbs}>
        <Link to="/admin" className="hover:text-ink">
          Admin console
        </Link>
        {trail.map((t) => (
          <Fragment key={t.label}>
            <ChevronRight className="size-3.5 text-ink-faint" aria-hidden />
            {t.to ? (
              <Link to={t.to} params={t.params} className="hover:text-ink">
                {t.label}
              </Link>
            ) : (
              <span>{t.label}</span>
            )}
          </Fragment>
        ))}
      </div>
      <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-2">
        <h1 className={c.title}>{title}</h1>
        {actions}
      </div>
      {o && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className={c.meta}>
            <Building2 className="size-3.5 text-ink-muted" aria-hidden />
            {o.scope.institution
              ? 'Whole institution'
              : o.scope.departments.map((d) => d.code).join(', ')}
          </span>
          {o.currentSemester && (
            <span className={c.meta}>
              <CalendarRange className="size-3.5 text-ink-muted" aria-hidden />
              {o.currentSemester.label} · {o.currentSemester.year}
            </span>
          )}
          {o.health && (
            <Link to="/admin/system" className={c.meta}>
              <Dot
                tone={
                  o.health.status === 'ok' ? 'ok' : o.health.status === 'degraded' ? 'warn' : 'bad'
                }
              />
              {o.health.status === 'ok'
                ? 'All systems normal'
                : `${o.health.failing.length} service${o.health.failing.length === 1 ? '' : 's'} down`}
            </Link>
          )}
          {o.maintenance && <Badge tone="warning">Maintenance on</Badge>}
        </div>
      )}
    </div>
  );
  return slot ? createPortal(content, slot) : content;
}

/* ───────────── building blocks ───────────── */

export function Dot({ tone, className }: { tone: keyof typeof c.dotTone; className?: string }) {
  return <span aria-hidden className={cn(c.dot, c.dotTone[tone], className)} />;
}

/** Figures in one strip. Each cell may link to the list behind it. */
export function Ledger({
  items,
  className,
}: {
  items: {
    label: string;
    value: ReactNode;
    hint?: ReactNode;
    to?: string;
    search?: Record<string, string>;
  }[];
  className?: string;
}) {
  const cols = {
    2: 'sm:grid-cols-2',
    3: 'sm:grid-cols-3',
    4: 'sm:grid-cols-2 lg:grid-cols-4',
    5: 'sm:grid-cols-3 lg:grid-cols-5',
    6: 'sm:grid-cols-3 lg:grid-cols-6',
  }[Math.min(Math.max(items.length, 2), 6) as 2];
  return (
    <div
      className={cn(c.ledger, 'grid-cols-1 divide-y sm:divide-y-0 sm:divide-x', cols, className)}
    >
      {items.map((i) => {
        const body = (
          <>
            <span className={text.overline}>{i.label}</span>
            <span className={c.ledgerValue}>{i.value}</span>
            {i.hint && <span className={text.meta}>{i.hint}</span>}
          </>
        );
        return i.to ? (
          <Link
            key={i.label}
            to={i.to}
            search={i.search}
            className={cn(
              c.ledgerCell,
              'transition-colors duration-[var(--dur-micro)] hover:bg-surface-hover',
            )}
          >
            {body}
          </Link>
        ) : (
          <div key={i.label} className={c.ledgerCell}>
            {body}
          </div>
        );
      })}
    </div>
  );
}

/** A working panel: title and actions on a hairline, content below. */
export function Panel({
  title,
  description,
  actions,
  children,
  className,
  flush,
}: {
  title?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  /** Content runs to the edges (tables). */
  flush?: boolean;
}) {
  return (
    <section className={cn(c.panel, className)}>
      {(title || actions) && (
        <header className={c.panelHead}>
          <div className="min-w-0">
            {typeof title === 'string' ? <h2 className={c.panelTitle}>{title}</h2> : title}
            {description && <p className={text.meta}>{description}</p>}
          </div>
          {actions && <div className={c.toolbar}>{actions}</div>}
        </header>
      )}
      <div className={flush ? undefined : 'p-5'}>{children}</div>
    </section>
  );
}

export function Toolbar({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn(c.toolbar, className)}>{children}</div>;
}

export function SearchBox({
  value,
  onChange,
  placeholder,
  className,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  className?: string;
}) {
  return (
    <label className={cn('relative block', className)}>
      <span className="sr-only">{placeholder}</span>
      <Search
        aria-hidden
        className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-faint"
      />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className={cn(c.control, 'w-full pl-9 placeholder:text-ink-faint')}
      />
    </label>
  );
}

export function Select({
  label,
  className,
  children,
  ...props
}: ComponentProps<'select'> & { label: string }) {
  return (
    <select aria-label={label} className={cn(c.control, 'pr-8', className)} {...props}>
      {children}
    </select>
  );
}

/** A dense table on its own solid ground. */
export function DataTable({
  head,
  children,
  className,
}: {
  head: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('overflow-x-auto', className)}>
      <table className={table.table}>
        <thead>
          <tr>{head}</tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}
export function Th({ children, className, ...props }: ComponentProps<'th'>) {
  return (
    <th
      scope="col"
      className={cn(table.th, 'text-sm text-ink-muted first:pl-5 last:pr-5', className)}
      {...props}
    >
      {children}
    </th>
  );
}
export function Td({ children, className, ...props }: ComponentProps<'td'>) {
  return (
    <td className={cn(table.td, 'py-2.5 first:pl-5 last:pr-5', className)} {...props}>
      {children}
    </td>
  );
}
export function Tr({ children, className, ...props }: ComponentProps<'tr'>) {
  return (
    <tr className={cn(table.row, className)} {...props}>
      {children}
    </tr>
  );
}

export function Mono({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={cn(c.mono, className)}>{children}</span>;
}

export function Person({
  name,
  sub,
  to,
  params,
}: {
  name: string;
  sub?: ReactNode;
  to?: string;
  params?: Record<string, string>;
}) {
  const inner = (
    <span className="flex min-w-0 items-center gap-3">
      <UserAvatar name={name} className="size-8" />
      <span className="min-w-0">
        <span className="block truncate font-medium text-ink">{name}</span>
        {sub && <span className={cn('block truncate', text.meta)}>{sub}</span>}
      </span>
    </span>
  );
  return to ? (
    <Link to={to} params={params} className="block rounded-tile hover:underline">
      {inner}
    </Link>
  ) : (
    inner
  );
}

export function Tag({ tone = 'neutral', children }: { tone?: Tone; children: ReactNode }) {
  return <Badge tone={tone}>{children}</Badge>;
}

export function StatusTag({ status }: { status: string }) {
  return <Badge tone={statusTone[status] ?? 'neutral'}>{status}</Badge>;
}

/** Asks before a change that is hard to undo. A reason is recorded in the audit log. */
export function Confirm({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  danger,
  pending,
  onConfirm,
  children,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  title: string;
  description: ReactNode;
  confirmLabel: string;
  danger?: boolean;
  pending?: boolean;
  onConfirm: () => void;
  children?: ReactNode;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={title} description={description}>
        {children}
        <DialogActions>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button variant={danger ? 'danger' : 'default'} disabled={pending} onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </DialogActions>
      </DialogContent>
    </Dialog>
  );
}

/** A labelled figure inside a panel. */
export function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className={text.overline}>{label}</dt>
      <dd className="mt-1 truncate text-md">{children}</dd>
    </div>
  );
}

/** A small bar and percentage (attendance). */
export function Meter({ pct }: { pct: number | null }) {
  if (pct === null) return <span className="text-ink-faint">—</span>;
  const tone = pct >= 75 ? 'bg-success' : pct >= 50 ? 'bg-warning' : 'bg-danger';
  return (
    <span className="inline-flex items-center gap-2">
      <span className="relative h-1.5 w-16 overflow-hidden rounded-full bg-shell">
        <span
          className={cn('absolute inset-y-0 left-0 rounded-full', tone)}
          style={{ width: `${pct}%` }}
        />
      </span>
      <span className="tabular">{pct}%</span>
    </span>
  );
}
