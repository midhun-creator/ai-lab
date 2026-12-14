import { useQuery } from '@tanstack/react-query';
import { useRouterState } from '@tanstack/react-router';
import {
  ArrowRight,
  ArrowUp,
  CalendarCheck,
  CalendarClock,
  Clock3,
  FlaskConical,
  Lightbulb,
  MessageSquareWarning,
  RotateCcw,
  ScanText,
  Sparkles,
  TrendingUp,
  X,
  type LucideIcon,
} from 'lucide-react';
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '@/components/ui/button';
import { Kbd } from '@/components/ui/kbd';
import { PathLink } from '@/components/ui/path-link';
import { Tooltip } from '@/components/ui/tooltip';
import { surface, text } from '@/design/system';
import { useLiquidGlass } from '@/design/use-liquid-glass';
import { useAuth } from '@/lib/auth-context';
import { studentQueries } from '@/lib/student';
import { cn } from '@/lib/utils';
import { useMediaQuery } from '@/lib/use-media-query';
import { type OrbMood, TutorOrb } from './orb';
import { TutorCardView } from './tutor-cards';
import { type TutorMessage, useTutor } from './tutor-context';

/** The experiment on screen, so the tutor can talk about it. */
export function useTutorExperiment() {
  const path = useRouterState({ select: (s) => s.location.pathname });
  return /\/(?:experiments|workspace)\/([0-9a-f-]{36})/.exec(path)?.[1];
}

const ICONS: [RegExp, LucideIcon][] = [
  [/due|deadline/i, CalendarClock],
  [/attendance/i, CalendarCheck],
  [/doing|marks|grade/i, TrendingUp],
  [/class|tomorrow/i, Clock3],
  [/viva/i, Sparkles],
  [/quiz/i, Lightbulb],
  [/fix|correction/i, MessageSquareWarning],
  [/hint/i, Lightbulb],
  [/explain|aim/i, ScanText],
];
const iconFor = (s: string) => ICONS.find(([re]) => re.test(s))?.[1] ?? Sparkles;

/**
 * The conversation: header, messages and input. Used in the sidebar and inside the lab
 * workspace, so the tutor looks and behaves the same everywhere.
 */
export function TutorChat({
  onClose,
  experimentId,
  headerEnd,
  className,
}: {
  onClose?: () => void;
  experimentId?: string;
  /** An extra control at the end of the header (the lab workspace's collapse button). */
  headerEnd?: ReactNode;
  className?: string;
}) {
  const t = useTutor();
  const { state } = useAuth();
  const isStudent =
    state.status === 'authenticated' && state.me.roles.some((r) => r.role === 'STUDENT');
  const status = useQuery({ ...studentQueries.tutorStatus(experimentId), enabled: isStudent });
  const firstName =
    state.status === 'authenticated' ? state.me.user.fullName.split(' ')[0] : undefined;
  const scroller = useRef<HTMLDivElement>(null);
  const [draft, setDraft] = useState('');
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const exp = status.data?.experiment;
  const last = t.messages.at(-1);

  useLayoutEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: 'smooth' });
  }, [t.messages.length, t.pending]);

  useEffect(() => {
    const id = window.setTimeout(() => inputRef.current?.focus(), 120);
    return () => window.clearTimeout(id);
  }, []);

  const ask = (q: string) => {
    if (t.pending) return;
    t.send(q, experimentId);
    setDraft('');
    t.setTyping(false);
  };

  return (
    <div className={cn('flex h-full min-h-0 flex-col', className)}>
      <header className="flex items-center gap-3 border-b border-line-soft px-4 py-3.5">
        <TutorOrb size={42} mood={t.mood} track />
        <div className="min-w-0 flex-1">
          <p className="text-xl font-semibold leading-6">AI tutor</p>
          <p className={cn(text.meta, 'flex items-center gap-1.5')}>
            <span
              className={cn(
                'size-1.5 rounded-full',
                t.pending ? 'animate-pulse bg-orb' : 'bg-success',
              )}
            />
            {t.pending
              ? 'Thinking…'
              : status.data?.aiAvailable
                ? 'Online · AI and your coursework'
                : 'Online · answers from your coursework'}
          </p>
        </div>
        <Tooltip label="New conversation" side="bottom">
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="New conversation"
            disabled={!t.messages.length}
            onClick={t.reset}
          >
            <RotateCcw aria-hidden />
          </Button>
        </Tooltip>
        {headerEnd}
        {onClose && (
          <Tooltip label="Close (Esc)" side="bottom">
            <Button variant="ghost" size="icon-sm" aria-label="Close the tutor" onClick={onClose}>
              <X aria-hidden />
            </Button>
          </Tooltip>
        )}
      </header>

      {exp && (
        <div className="px-4 pt-3">
          <span className="inline-flex max-w-full items-center gap-2 rounded-full bg-orb-soft px-3 py-1 text-sm font-medium text-orb-deep">
            <FlaskConical className="size-3.5 shrink-0" aria-hidden />
            <span className="truncate">
              Helping with Exp {exp.number} · {exp.title}
            </span>
          </span>
        </div>
      )}

      <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto px-4 py-4" aria-live="polite">
        {t.messages.length === 0 ? (
          <Welcome
            name={firstName}
            mood={t.mood}
            hasExperiment={!!exp}
            suggestions={status.data?.suggestions ?? []}
            onAsk={ask}
          />
        ) : (
          <ol className="space-y-5">
            {t.messages.map((m) => (
              <MessageView key={m.id} m={m} onNavigate={onClose} />
            ))}
            {t.pending && (
              <li className="flex items-center gap-3">
                <TutorOrb size={28} mood="thinking" />
                <span className="tutor-dots flex items-center gap-1 rounded-full bg-shell px-3.5 py-3">
                  <span />
                  <span />
                  <span />
                </span>
              </li>
            )}
            {!t.pending && last?.role === 'tutor' && !!last.reply?.suggestions.length && (
              <li className="flex flex-wrap gap-2 pl-10">
                {last.reply.suggestions.map((s) => (
                  <Chip key={s} onClick={() => ask(s)}>
                    {s}
                  </Chip>
                ))}
              </li>
            )}
          </ol>
        )}
      </div>

      <form
        className="border-t border-line-soft p-3"
        onSubmit={(e) => {
          e.preventDefault();
          ask(draft);
        }}
      >
        <div
          className={cn(
            'flex items-end gap-2 rounded-card border bg-surface p-1.5 pl-4 transition-[border-color,box-shadow] duration-[var(--dur-micro)]',
            draft ? 'border-orb ring-4 ring-orb-soft' : 'border-line',
          )}
        >
          <textarea
            ref={inputRef}
            rows={1}
            value={draft}
            onChange={(e) => {
              setDraft(e.target.value);
              t.setTyping(!!e.target.value.trim());
              e.target.style.height = 'auto';
              e.target.style.height = `${Math.min(e.target.scrollHeight, 120)}px`;
            }}
            onBlur={() => t.setTyping(false)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                ask(draft);
              }
              if (e.key === 'Escape') onClose?.();
            }}
            placeholder={exp ? `Ask about ${exp.title}…` : 'Ask me anything…'}
            aria-label="Ask the AI tutor"
            maxLength={1000}
            className="max-h-[120px] min-h-10 flex-1 resize-none bg-transparent py-2 text-lg leading-6 outline-none placeholder:text-ink-faint"
          />
          <Button
            type="submit"
            size="icon"
            aria-label="Send"
            disabled={!draft.trim() || t.pending}
            className="shrink-0"
          >
            <ArrowUp aria-hidden />
          </Button>
        </div>
        <p className={cn(text.meta, 'mt-2 flex items-center justify-center gap-1.5 text-center')}>
          {status.data?.aiAvailable
            ? 'AI answers can be wrong.'
            : 'Answers come from your own coursework.'}
          <span className="hidden items-center gap-1 sm:inline-flex">
            · <Kbd>⌘</Kbd>
            <Kbd>J</Kbd> to open
          </span>
        </p>
      </form>
    </div>
  );
}

function Welcome({
  name,
  mood,
  hasExperiment,
  suggestions,
  onAsk,
}: {
  name?: string;
  mood: OrbMood;
  hasExperiment: boolean;
  suggestions: string[];
  onAsk: (q: string) => void;
}) {
  return (
    <div className="flex min-h-full flex-col">
      <div className="flex flex-1 flex-col items-center justify-center py-6 text-center">
        <TutorOrb size={96} mood={mood} track className="float" />
        <p className="mt-6 text-3xl font-semibold">Hi{name ? `, ${name}` : ''}!</p>
        <p className={cn(text.caption, 'mt-1 max-w-[280px]')}>
          {hasExperiment
            ? 'I can explain this experiment, nudge you when you’re stuck, or run a viva practice.'
            : 'Ask about your deadlines, attendance, marks or classes, or practise before your lab.'}
        </p>
      </div>
      <div className="stagger-inner grid grid-cols-2 gap-2">
        {suggestions.map((s) => {
          const Icon = iconFor(s);
          return (
            <button
              key={s}
              type="button"
              onClick={() => onAsk(s)}
              className={cn(
                surface.well,
                'group flex flex-col items-start gap-2 p-3 text-left text-md font-medium transition-colors duration-[var(--dur-micro)] hover:bg-orb-soft',
              )}
            >
              <span className="grid size-7 place-items-center rounded-full bg-surface text-orb-deep shadow-card transition-transform group-hover:scale-110">
                <Icon className="size-3.5" aria-hidden />
              </span>
              {s}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function Chip({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="tutor-word rounded-full border border-line px-3 py-1.5 text-sm font-medium transition-colors duration-[var(--dur-micro)] hover:border-orb hover:bg-orb-soft hover:text-orb-deep"
    >
      {children}
    </button>
  );
}

function MessageView({ m, onNavigate }: { m: TutorMessage; onNavigate?: () => void }) {
  // Only messages that just arrived type themselves in.
  const [fresh] = useState(() => Date.now() - m.at < 1500);
  if (m.role === 'user') {
    return (
      <li className="flex justify-end">
        <p className="animate-pop-in max-w-[85%] whitespace-pre-wrap rounded-card rounded-br-lg bg-primary px-4 py-2.5 text-md text-primary-foreground">
          {m.text}
        </p>
      </li>
    );
  }
  const words = m.text.split(/\s+/).length;
  const after = fresh ? Math.min(words * 22, 1400) : 0;
  return (
    <li className="flex items-start gap-3">
      <TutorOrb size={28} mood="idle" className="mt-1" />
      <div className="min-w-0 flex-1 space-y-2.5">
        <div className="rounded-card rounded-tl-lg bg-shell px-4 py-3 text-md leading-6">
          <RichText source={m.text} animate={fresh} />
        </div>
        {(m.reply?.cards.length || m.reply?.link) && (
          <div className="tutor-word space-y-2.5" style={{ animationDelay: `${after}ms` }}>
            {m.reply?.cards.map((c, i) => (
              <TutorCardView key={i} card={c} onNavigate={onNavigate} />
            ))}
            {m.reply?.link && (
              <PathLink
                to={m.reply.link.to}
                onClick={onNavigate}
                className="inline-flex items-center gap-1.5 rounded-full bg-orb-soft px-3 py-1.5 text-sm font-medium text-orb-deep transition-colors hover:bg-orb hover:text-primary-foreground"
              >
                {m.reply.link.label} <ArrowRight className="size-3.5" aria-hidden />
              </PathLink>
            )}
          </div>
        )}
      </div>
    </li>
  );
}

/** Paragraphs, **bold** and `code`; words fade in one after another when `animate`. */
function RichText({ source, animate }: { source: string; animate: boolean }) {
  let n = 0;
  return (
    <>
      {source.split(/\n{2,}/).map((para, p) => (
        <p key={p} className={p ? 'mt-2' : undefined}>
          {para.split(/(\*\*[^*]+\*\*|`[^`]+`)/).map((seg, s) => {
            const bold = seg.startsWith('**');
            const code = seg.startsWith('`');
            const body = bold ? seg.slice(2, -2) : code ? seg.slice(1, -1) : seg;
            return body.split(/(\s+)/).map((w, i) => {
              if (!w.trim()) return w;
              const delay = animate ? Math.min(n++ * 22, 1400) : 0;
              const cls = cn(
                animate && 'tutor-word',
                bold && 'font-semibold',
                code && 'rounded bg-surface px-1 font-mono text-sm',
              );
              return (
                <span
                  key={`${s}-${i}`}
                  className={cls}
                  style={animate ? { animationDelay: `${delay}ms` } : undefined}
                >
                  {w}
                </span>
              );
            });
          })}
        </p>
      ))}
    </>
  );
}

function useIsDesktop() {
  return useMediaQuery('(min-width: 1024px)');
}

/**
 * Large screens: a floating panel beside the page that takes room from it.
 * Smaller screens: a sheet over the page.
 */
export function TutorSidebar() {
  const t = useTutor();
  const desktop = useIsDesktop();
  const experimentId = useTutorExperiment();
  const close = () => t.setOpen(false);

  if (desktop) {
    return (
      <div
        className="tutor-dock sticky top-2 h-[calc(100dvh-16px)] shrink-0 overflow-hidden sm:top-3 sm:h-[calc(100dvh-24px)] lg:top-4 lg:h-[calc(100dvh-32px)]"
        data-open={t.open}
        aria-hidden={!t.open}
        inert={!t.open}
      >
        <aside
          aria-label="AI tutor"
          className={cn(
            surface.card,
            'tutor-panel ml-4 h-full w-[420px] overflow-hidden rounded-shell',
          )}
        >
          {t.open && <TutorChat onClose={close} experimentId={experimentId} />}
        </aside>
      </div>
    );
  }
  if (!t.open) return null;
  return createPortal(
    <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-label="AI tutor">
      <button
        type="button"
        aria-label="Close the tutor"
        onClick={close}
        className={cn(surface.scrim, 'absolute inset-0')}
      />
      <aside
        className={cn(
          surface.card,
          'absolute inset-y-2 right-2 w-[min(420px,calc(100vw-16px))] overflow-hidden [animation:tutor-sheet-in_var(--dur-panel)_var(--ease-out)]',
        )}
      >
        <TutorChat onClose={close} experimentId={experimentId} />
      </aside>
    </div>,
    document.body,
  );
}

/** A short spoken-style caption of the newest answer, floating over the page. */
export function TutorCaption() {
  const t = useTutor();
  const captionGlass = useLiquidGlass<HTMLButtonElement>({ pointer: false });
  const c = t.caption;
  if (!c) return null;
  const line = c.text.replace(/\*\*|`/g, '').split(/(?<=[.!?])\s/)[0] ?? '';
  return (
    <button
      type="button"
      onClick={t.dismissCaption}
      key={c.id}
      ref={captionGlass}
      // Dark glass, so it keeps today's dark caption look over whatever is behind it.
      className={cn(
        surface.float,
        'tutor-caption fixed bottom-8 left-1/2 z-40 hidden max-w-[min(560px,calc(100vw-520px))] -translate-x-1/2 items-center gap-3 py-2 pl-2 pr-5 text-left lg:flex',
      )}
    >
      <TutorOrb size={30} mood="speaking" />
      <span className="shrink-0 text-sm font-semibold text-orb-soft">Tutor</span>
      <span className="truncate text-lg font-medium">
        {line.length > 90 ? `${line.slice(0, 88)}…` : line}
      </span>
    </button>
  );
}

/** The tutor's entry point: the orb itself, in the rail and the phone bar. */
export function TutorLauncher({
  size = 44,
  label = 'AI tutor',
}: {
  size?: number;
  label?: string;
}) {
  const t = useTutor();
  return (
    <Tooltip label={`${label} (⌘J)`}>
      <button
        type="button"
        onClick={t.toggle}
        aria-label={t.open ? 'Close the AI tutor' : 'Open the AI tutor'}
        aria-expanded={t.open}
        data-dock-item=""
        className={cn(
          'grid place-items-center rounded-full transition-colors duration-[var(--dur-micro)]',
          t.open && 'bg-orb-soft',
        )}
        style={{ width: size, height: size }}
      >
        <span data-dock-icon="" className="grid place-items-center">
          <TutorOrb size={Math.round(size * 0.78)} mood={t.mood} track />
        </span>
      </button>
    </Tooltip>
  );
}
