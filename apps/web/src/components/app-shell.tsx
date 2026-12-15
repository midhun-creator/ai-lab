import { useRouterState } from '@tanstack/react-router';
import { Wrench } from 'lucide-react';
import { type ReactNode, useCallback, useLayoutEffect, useRef, useState } from 'react';
import { TutorCaption, TutorSidebar } from '@/components/tutor/tutor-panel';
import { TooltipProvider } from '@/components/ui/tooltip';
import { useAuth } from '@/lib/auth-context';
import { setPreferences, usePreferences } from '@/lib/preferences';
import { useMediaQuery } from '@/lib/use-media-query';
import { useTutor } from '@/components/tutor/tutor-context';
import { HeaderActions } from './shell/header-actions';
import { BottomBar, IconRail } from './shell/icon-rail';
import { cn } from '@/lib/utils';
import { IntroOverlay, useIntro } from './shell/intro';
import { useRowGlide } from '@/design/glide';
import { surface } from '@/design/system';
import { usePointerEffects } from '@/design/pointer-effects';
import { TitleSlotContext } from './shell/page-header';

export const SIGNED_OUT_KEY = 'ailab-signed-out';

/**
 * Page → shell → rail + header + content (DESIGN.md §5).
 * The rail, logo, search and icon buttons stay put; on each page change the old page fades
 * out (a view transition on the title and content only) while the new one builds in
 * (DESIGN.md §7).
 */
export function AppShell({ children }: { children: ReactNode }) {
  const { logout, hasRole, state } = useAuth();
  const me = state.status === 'authenticated' ? state.me : null;
  // The tutor is for students, and only while the institution allows it (admin → Access).
  const isStudent = hasRole('STUDENT') && me?.access.student.aiTutor !== false;
  const isAdmin = hasRole('INSTITUTION_ADMIN') || hasRole('DEPARTMENT_ADMIN');
  const closed = !!me?.maintenance.enabled && !isAdmin;
  // One key per page, not per URL: a page's own tabs (a course's sections) change the URL
  // without rebuilding the page around them. The first match below the layout is the page.
  const pageKey = useRouterState({
    select: (s) => s.matches.find((m) => m.routeId !== '__root__' && m.routeId !== '/_app')?.id,
  });
  const [titleSlot, setTitleSlot] = useState<HTMLElement | null>(null);
  const intro = useIntro();
  usePointerEffects();
  useRowGlide();
  const { rail } = usePreferences();

  // The rail's height feeds its sticky offset (theme.css, .rail-sticky). Measured only
  // when its size changes, never on scroll, and written straight to CSS: no re-renders.
  const railRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = railRef.current;
    if (!el) return;
    const set = () => el.style.setProperty('--rail-h', `${el.offsetHeight}px`);
    set();
    const ro = new ResizeObserver(set);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const tutor = useTutor();
  // Below 1600px the open tutor and the labelled sidebar don't both fit beside the page:
  // the sidebar folds to icons while the tutor is open (the saved choice is kept).
  const roomy = useMediaQuery('(min-width: 100rem)');
  const tutorTakesRoom = isStudent && tutor.open && !roomy;
  const railShown = rail === 'expanded' && !tutorTakesRoom ? 'expanded' : 'collapsed';
  const toggleRail = useCallback(() => {
    if (railShown === 'expanded') return setPreferences({ rail: 'collapsed' });
    if (tutorTakesRoom) tutor.setOpen(false);
    setPreferences({ rail: 'expanded' });
  }, [railShown, tutorTakesRoom, tutor]);

  const signOut = useCallback(() => {
    sessionStorage.setItem(SIGNED_OUT_KEY, '1');
    sessionStorage.removeItem('ailab-intro-played');
    // The route guard sends the visitor to /login once the session has ended.
    void logout();
  }, [logout]);

  const { play: replayIntro } = intro;

  return (
    <TooltipProvider delayDuration={250} skipDelayDuration={100}>
      <div
        className={cn(
          'flex min-h-dvh items-start bg-page p-2 sm:p-3 lg:p-4',
          intro.holding && 'intro-hold',
        )}
      >
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-full focus:bg-surface focus:px-4 focus:py-2 focus:shadow-pop"
        >
          Skip to content
        </a>
        <div className="mx-auto flex min-h-[calc(100dvh-16px)] min-w-0 max-w-[1600px] flex-1 flex-col rounded-card bg-frame px-4 pb-28 pt-5 sm:min-h-[calc(100dvh-24px)] sm:px-6 sm:pt-6 lg:min-h-[calc(100dvh-32px)] lg:rounded-shell lg:px-8 lg:pb-10 lg:pt-8">
          <div className="app-grid flex-1" data-rail={railShown}>
            <aside className="rail-column hidden lg:block">
              <div ref={railRef} className="rail-sticky">
                <IconRail
                  onSignOut={signOut}
                  expanded={railShown === 'expanded'}
                  onToggle={toggleRail}
                />
              </div>
            </aside>

            <div className="min-w-0">
              <header className="flex flex-col gap-5 pb-7 md:flex-row md:items-start md:justify-between lg:min-h-[88px]">
                {/* Stable: each page portals its title in, so it is never briefly missing. */}
                <div ref={setTitleSlot} className="page-title-slot min-w-0 md:pt-1" />
                <HeaderActions onSignOut={signOut} onReplayIntro={replayIntro} />
              </header>
              <TitleSlotContext.Provider value={titleSlot}>
                <main id="main" key={`${pageKey}:${intro.runId}`} className="page-main min-w-0">
                  {closed ? <MaintenanceNotice message={me!.maintenance.message} /> : children}
                </main>
              </TitleSlotContext.Provider>
            </div>
          </div>
        </div>
        {isStudent && <TutorSidebar />}
        <BottomBar onSignOut={signOut} />
      </div>
      {isStudent && <TutorCaption />}
      <IntroOverlay phase={intro.phase} setPhase={intro.setPhase} onCovered={intro.onCovered} />
    </TooltipProvider>
  );
}

/** While an admin has the app in maintenance, students and teachers see this instead of pages. */
function MaintenanceNotice({ message }: { message: string }) {
  return (
    <section className={cn(surface.cardSolid, 'mx-auto mt-10 max-w-xl p-8 text-center')}>
      <Wrench className="mx-auto size-8 text-ink-muted" aria-hidden />
      <h1 className="mt-4 text-2xl font-semibold">Down for maintenance</h1>
      <p className="mt-2 text-md text-ink-muted">
        {message ||
          'The app is closed for maintenance for a short while. Your work is saved; please come back soon.'}
      </p>
    </section>
  );
}
