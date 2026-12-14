import { useQuery } from '@tanstack/react-query';
import { Link, useRouterState } from '@tanstack/react-router';
import { LayoutGrid, LogOut, X } from 'lucide-react';
import { Dialog as D } from 'radix-ui';
import { type CSSProperties, useEffect, useRef, useState } from 'react';
import { LogoMark } from '@/components/logo';
import { TutorOrb } from '@/components/tutor/orb';
import { useTutor } from '@/components/tutor/tutor-context';
import { TutorLauncher } from '@/components/tutor/tutor-panel';
import { UserAvatar } from '@/components/ui/avatar';
import { Kbd } from '@/components/ui/kbd';
import { SlidingIndicator } from '@/components/ui/sliding-indicator';
import { useDock } from '@/design/dock';
import { Tooltip } from '@/components/ui/tooltip';
import { liquid, surface } from '@/design/system';
import { useLiquidGlass } from '@/design/use-liquid-glass';
import { useAuth, useMe } from '@/lib/auth-context';
import { notificationsQuery, studentQueries } from '@/lib/student';
import { teacherQueries } from '@/lib/teacher';
import { cn } from '@/lib/utils';
import { NAV_GROUPS, type Section, useNavigation } from './nav';
import { UserMenu } from './user-menu';

/*
 * One sidebar, three forms (motion from the navigation reference, look from DESIGN.md):
 * - desktop, collapsed: the floating icon pill, with tooltips;
 * - desktop, expanded: the same pill widened into a labelled panel with group headings,
 *   live counts and the account row. The chevron on its edge (or ⌘\) switches; the page
 *   narrows alongside, and the choice is remembered;
 * - phone and tablet: the bottom bar's menu button slides the expanded form in as a drawer.
 * Icons keep their place in every form; only the labels come and go.
 */

const TODO_STATES = ['TODO', 'DRAFT', 'RETURNED'];
const stagger = (i: number) => ({ '--i': i }) as CSSProperties;

/** Live counts for the sidebar: open assignments, work to review and unread notifications. */
function useBadges() {
  const { hasRole } = useAuth();
  const student = hasRole('STUDENT');
  const teacher = hasRole('TEACHER');
  const notes = useQuery(notificationsQuery);
  const work = useQuery({ ...studentQueries.assignments(), enabled: student });
  const review = useQuery({ ...teacherQueries.review(), enabled: teacher });
  return {
    notifications: notes.data?.unread ?? 0,
    assignments: (work.data ?? []).filter((a) => TODO_STATES.includes(a.state)).length,
    review: review.data
      ? review.data.assignments.filter((a) => a.status !== 'GRADED').length + review.data.lab.length
      : 0,
  };
}

function useWorkspaceLabel() {
  const { hasRole } = useAuth();
  if (hasRole('STUDENT')) return 'Student workspace';
  if (hasRole('TEACHER')) return 'Teacher workspace';
  return 'Workspace';
}

const rowBase =
  'rail-row relative flex w-full items-center rounded-full text-left text-ink hover:bg-surface-hover';

function NavRow({
  item,
  i,
  expanded,
  count = 0,
  onNavigate,
}: {
  item: Section;
  i: number;
  expanded: boolean;
  count?: number;
  onNavigate?: () => void;
}) {
  return (
    <Tooltip label={count ? `${item.label} · ${count}` : item.label} disabled={expanded}>
      <Link
        to={item.to}
        activeOptions={{ exact: item.exact }}
        onClick={onNavigate}
        data-dock-item=""
        className={cn(
          rowBase,
          'data-[status=active]:text-primary-foreground data-[status=active]:hover:bg-transparent',
        )}
      >
        {() => (
          <>
            <span
              data-dock-icon=""
              className="relative grid h-full w-11 shrink-0 place-items-center"
            >
              <item.icon className="size-[22px]" strokeWidth={1.75} aria-hidden />
              {count > 0 && (
                <span
                  className="rail-collapsed-only absolute right-2 top-2 size-2.5 rounded-full bg-danger ring-2 ring-surface"
                  aria-hidden
                />
              )}
            </span>
            <span
              className="rail-label min-w-0 flex-1 truncate pr-10 text-md font-medium"
              style={stagger(i)}
            >
              {item.label}
            </span>
            {count > 0 && (
              <span
                className="rail-label absolute right-2.5 grid h-6 min-w-6 place-items-center rounded-full bg-danger px-1.5 text-xs font-semibold text-primary-foreground"
                style={stagger(i)}
              >
                <span className="sr-only">, </span>
                {count > 99 ? '99+' : count}
              </span>
            )}
          </>
        )}
      </Link>
    </Tooltip>
  );
}

/** The tutor entry: the orb, plus "Ask the tutor" when there is room for words. */
function TutorRow({ i, expanded, onOpen }: { i: number; expanded: boolean; onOpen?: () => void }) {
  const t = useTutor();
  return (
    <Tooltip label="AI tutor (⌘J)" disabled={expanded}>
      <button
        type="button"
        onClick={() => {
          onOpen?.();
          t.toggle();
        }}
        aria-label={t.open ? 'Close the AI tutor' : 'Open the AI tutor'}
        aria-expanded={t.open}
        data-dock-item=""
        className={cn(rowBase, t.open && 'bg-orb-soft hover:bg-orb-soft')}
      >
        <span data-dock-icon="" className="grid h-full w-11 shrink-0 place-items-center">
          <TutorOrb size={34} mood={t.mood} track />
        </span>
        <span
          className="rail-label min-w-0 flex-1 truncate text-md font-medium text-ink-muted"
          style={stagger(i)}
        >
          Ask the tutor…
        </span>
        <Kbd className="rail-label absolute right-2.5 max-lg:hidden" style={stagger(i)}>
          ⌘J
        </Kbd>
      </button>
    </Tooltip>
  );
}

/** The black highlight behind the current section; it glides when the section changes. */
function NavHighlight() {
  const path = useRouterState({ select: (s) => s.location.pathname });
  return (
    <SlidingIndicator
      active='a[data-status="active"]'
      watch={path}
      className="rounded-full bg-primary"
    />
  );
}

/** A group heading when expanded; collapsed, only a small gap remains (no divider). */
function GroupHeading({ label, i }: { label: string; i: number }) {
  return (
    <div className="rail-heading relative shrink-0">
      <span
        className="rail-label absolute bottom-1 left-3 text-xs font-semibold uppercase tracking-wider text-ink-faint"
        style={stagger(i)}
        aria-hidden
      >
        {label}
      </span>
    </div>
  );
}

/** Tutor, grouped sections, then the footer sections (notifications, settings). */
function SidebarSections({ expanded, onNavigate }: { expanded: boolean; onNavigate?: () => void }) {
  const nav = useNavigation();
  const badges = useBadges();
  // Same order as the original rail; the tutor keeps its place after Lab.
  const groups = NAV_GROUPS.map((g) => ({
    ...g,
    items: nav.main.filter((s) => s.group === g.id),
  })).filter((g) => g.items.length > 0);
  let i = 1;
  return (
    <>
      {groups.map((g) => (
        <div key={g.id} role="group" aria-label={g.label} className="rail-list">
          <GroupHeading label={g.label} i={i++} />
          {g.items.map((item) =>
            item.action === 'tutor' ? (
              <TutorRow key={item.to} i={i++} expanded={expanded} onOpen={onNavigate} />
            ) : (
              <NavRow
                key={item.to}
                item={item}
                i={i++}
                expanded={expanded}
                count={item.badge ? badges[item.badge] : 0}
                onNavigate={onNavigate}
              />
            ),
          )}
        </div>
      ))}
      {nav.meta.length > 0 && (
        <div className="rail-list rail-meta border-t border-transparent transition-colors duration-[var(--dur-rail)] in-data-[rail=expanded]:border-line-soft">
          {nav.meta.map((item) => (
            <NavRow
              key={item.to}
              item={item}
              i={i++}
              expanded={expanded}
              count={item.badge ? badges[item.badge] : 0}
              onNavigate={onNavigate}
            />
          ))}
        </div>
      )}
    </>
  );
}

/** Avatar with name and email; opens the account menu. */
function AccountRow({
  onSignOut,
  side,
  inset = false,
}: {
  onSignOut: () => void;
  side: 'right' | 'top';
  /** Inside a padded panel (the drawer): icons line up with the rows above. */
  inset?: boolean;
}) {
  const me = useMe();
  return (
    <UserMenu
      onSignOut={onSignOut}
      side={side}
      trigger={
        <button
          type="button"
          aria-label={`Account menu for ${me.user.fullName}`}
          data-dock-item=""
          className="flex h-11 w-full items-center rounded-full text-left transition-colors duration-[var(--dur-micro)] hover:bg-surface-hover"
        >
          <span
            data-dock-icon="small"
            className={cn(
              'grid shrink-0 place-items-center',
              inset ? 'w-11' : 'w-[var(--rail-collapsed)]',
            )}
          >
            <UserAvatar name={me.user.fullName} src={me.user.avatarUrl} className="size-11" />
          </span>
          <span className="rail-label min-w-0 flex-1 pr-3" style={stagger(20)}>
            <span className="block truncate text-md font-semibold">{me.user.fullName}</span>
            <span className="block truncate text-sm text-ink-muted">{me.user.email}</span>
          </span>
        </button>
      }
    />
  );
}

function SignOutRow({
  onSignOut,
  expanded,
  inset = false,
}: {
  onSignOut: () => void;
  expanded: boolean;
  inset?: boolean;
}) {
  return (
    <Tooltip label="Sign out" disabled={expanded}>
      <button
        type="button"
        onClick={onSignOut}
        data-dock-item=""
        className="flex h-11 w-full items-center rounded-full text-left text-ink transition-colors duration-[var(--dur-micro)] hover:bg-surface-hover"
      >
        <span
          data-dock-icon=""
          className={cn(
            'grid shrink-0 place-items-center',
            inset ? 'w-11' : 'w-[var(--rail-collapsed)]',
          )}
        >
          <LogOut className="size-[22px]" strokeWidth={1.75} aria-hidden />
        </span>
        <span className="rail-label text-md font-medium" style={stagger(19)}>
          Sign out
        </span>
      </button>
    </Tooltip>
  );
}

/** Desktop sidebar. The grid column around it reads `data-rail` and narrows the page. */
export function IconRail({
  onSignOut,
  expanded,
  onToggle,
}: {
  onSignOut: () => void;
  expanded: boolean;
  onToggle: () => void;
}) {
  const workspace = useWorkspaceLabel();
  const toggle = useRef(onToggle);
  toggle.current = onToggle;

  // ⌘\ or Ctrl+\ switches the sidebar from anywhere.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === '\\') {
        e.preventDefault();
        toggle.current();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Dock magnification on the compact rail only; the labelled panel keeps its row hover.
  const dock = useDock<HTMLDivElement>({ axis: 'y', enabled: !expanded });

  return (
    <div ref={dock} className="relative flex flex-col">
      <div className="flex h-[88px] shrink-0 items-center">
        <Link
          to="/"
          aria-label="AI LAB home"
          data-intro-target=""
          className="grid w-[var(--rail-collapsed)] shrink-0 place-items-center rounded-full"
        >
          <LogoMark className="size-12" />
        </Link>
        <span className="rail-label ml-2 min-w-0" style={stagger(0)}>
          <span className="block text-xl font-semibold tracking-tight">AI LAB</span>
          <span className="block truncate text-sm text-ink-muted">{workspace}</span>
        </span>
      </div>

      <nav
        id="app-sidebar"
        aria-label="Main"
        className={cn(surface.card, 'relative mt-3 flex min-h-0 flex-col p-[7px]')}
      >
        <Tooltip label={expanded ? 'Collapse sidebar  ⌘\\' : 'Expand sidebar  ⌘\\'}>
          <button
            type="button"
            onClick={onToggle}
            aria-label={expanded ? 'Collapse sidebar' : 'Expand sidebar'}
            aria-expanded={expanded}
            aria-controls="app-sidebar"
            data-dir={expanded ? 'close' : 'open'}
            className="rail-handle"
          >
            <span className="rail-grip" aria-hidden />
          </button>
        </Tooltip>
        <div className="rail-scroll rail-list relative">
          <NavHighlight />
          <SidebarSections expanded={expanded} />
        </div>
      </nav>

      <div className="mt-2 flex shrink-0 flex-col">
        <SignOutRow onSignOut={onSignOut} expanded={expanded} />
        <AccountRow onSignOut={onSignOut} side="right" />
      </div>
    </div>
  );
}

/** Sections kept on the phone bar; everything is in the menu drawer. */
const BAR_SLOTS = 4;

/** Below the large breakpoint: four sections, the tutor, the menu drawer and the avatar. */
export function BottomBar({ onSignOut }: { onSignOut: () => void }) {
  const nav = useNavigation();
  const [open, setOpen] = useState(false);
  const workspace = useWorkspaceLabel();
  const bar = [...nav.main, ...nav.meta].filter((s) => !s.action).slice(0, BAR_SLOTS);
  const tutor = nav.main.find((s) => s.action === 'tutor');
  const close = () => setOpen(false);
  // Glass: the bar floats over the page all the time. No pointer light on touch screens.
  const dock = useDock<HTMLElement>({ axis: 'x' });
  const barGlass = useLiquidGlass<HTMLElement>({ pointer: false }, dock);
  const drawerGlass = useLiquidGlass<HTMLDivElement>({ pointer: false });
  return (
    <nav
      ref={barGlass}
      aria-label="Main"
      className={cn(
        surface.bar,
        'fixed inset-x-4 bottom-4 z-40 flex items-center justify-around px-3 py-2 lg:hidden',
      )}
    >
      <NavHighlight />
      {bar.map((item) => (
        <Tooltip key={item.to} label={item.label}>
          <Link
            to={item.to}
            activeOptions={{ exact: item.exact }}
            aria-label={item.label}
            data-dock-item=""
            className="relative grid size-11 place-items-center rounded-full text-ink transition-colors duration-[var(--dur-element)] hover:bg-surface-hover data-[status=active]:text-primary-foreground data-[status=active]:hover:bg-transparent"
          >
            <item.icon data-dock-icon="" className="size-[22px]" strokeWidth={1.75} aria-hidden />
          </Link>
        </Tooltip>
      ))}
      {tutor && <TutorLauncher label={tutor.label} />}
      <D.Root open={open} onOpenChange={setOpen}>
        <D.Trigger asChild>
          <button
            type="button"
            aria-label="Open the menu"
            data-dock-item=""
            className={cn(
              'grid size-11 place-items-center rounded-full text-ink transition-colors duration-[var(--dur-micro)] hover:bg-surface-hover',
              open && 'bg-primary text-primary-foreground hover:bg-primary',
            )}
          >
            <LayoutGrid data-dock-icon="" className="size-[22px]" strokeWidth={1.75} aria-hidden />
          </button>
        </D.Trigger>
        <D.Portal>
          <D.Overlay className={cn(surface.scrim, liquid.scrim, 'fixed inset-0 z-50 lg:hidden')} />
          <D.Content
            data-rail="expanded"
            aria-describedby={undefined}
            ref={drawerGlass}
            className={cn(
              surface.pop,
              'nav-drawer fixed inset-y-2 left-2 z-50 flex w-[min(18rem,calc(100vw-1rem))] flex-col overflow-y-auto rounded-card p-[7px] lg:hidden',
            )}
          >
            <D.Title className="sr-only">Menu</D.Title>
            <div className="flex h-16 shrink-0 items-center">
              <span className="grid size-11 shrink-0 place-items-center">
                <LogoMark className="size-10" />
              </span>
              <span className="rail-label ml-2 min-w-0 flex-1" style={stagger(0)}>
                <span className="block text-lg font-semibold tracking-tight">AI LAB</span>
                <span className="block truncate text-sm text-ink-muted">{workspace}</span>
              </span>
              <D.Close
                aria-label="Close the menu"
                className="grid size-10 shrink-0 place-items-center rounded-full text-ink-muted transition-colors hover:bg-surface-hover hover:text-ink"
              >
                <X className="size-5" aria-hidden />
              </D.Close>
            </div>
            <div className="relative flex flex-1 flex-col gap-0.5">
              <NavHighlight />
              <SidebarSections expanded onNavigate={close} />
            </div>
            <div className="mt-3 flex flex-col gap-1 border-t border-line-soft pt-2">
              <SignOutRow onSignOut={onSignOut} expanded inset />
              <AccountRow onSignOut={onSignOut} side="top" inset />
            </div>
          </D.Content>
        </D.Portal>
      </D.Root>
      <UserMenu onSignOut={onSignOut} side="top" />
    </nav>
  );
}
