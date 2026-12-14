import { useNavigate } from '@tanstack/react-router';
import { ArrowRight, LogOut, Search, Sparkles, type LucideIcon } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { TutorOrb } from '@/components/tutor/orb';
import { useTutor } from '@/components/tutor/tutor-context';
import { Kbd } from '@/components/ui/kbd';
import { liquid, surface } from '@/design/system';
import { useLiquidGlass } from '@/design/use-liquid-glass';
import { useAuth } from '@/lib/auth-context';
import { cn } from '@/lib/utils';
import { useNavigation } from './nav';
import { SlidingIndicator } from '@/components/ui/sliding-indicator';

interface Command {
  id: string;
  label: string;
  hint: string;
  icon: LucideIcon;
  group: 'Jump to' | 'Actions';
  run: () => void;
}

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);

/**
 * "Search anything" pill with a command palette underneath (DESIGN.md §6, video-analysis §5.2).
 * At rest it is only the black search button; clicking it, ⌘K / Ctrl+K anywhere, "/" when not
 * typing, or tabbing to it grows the pill open (theme.css, .search-pill). Escape, a click
 * outside, choosing a result or the button again on an empty pill folds it back.
 */
export function CommandPalette({
  onSignOut,
  onReplayIntro,
}: {
  onSignOut: () => void;
  onReplayIntro: () => void;
}) {
  const navigate = useNavigate();
  const { pages } = useNavigation();
  const tutor = useTutor();
  const canAsk = useAuth().hasRole('STUDENT');
  const inputRef = useRef<HTMLInputElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const listGlass = useLiquidGlass<HTMLDivElement>();
  const listId = useId();
  /** The pill is open (wide, with the text field). */
  const [expanded, setExpanded] = useState(false);
  /** The results list under it is showing. */
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);

  const commands = useMemo<Command[]>(
    () => [
      ...pages.map((p) => ({
        id: `page:${p.to}:${p.label}`,
        label: p.label,
        hint: p.hint,
        icon: p.icon,
        group: 'Jump to' as const,
        run: () =>
          'action' in p && p.action === 'tutor' ? tutor.setOpen(true) : void navigate({ to: p.to }),
      })),
      {
        id: 'action:intro',
        label: 'Replay the intro',
        hint: 'Action',
        icon: Sparkles,
        group: 'Actions',
        run: onReplayIntro,
      },
      {
        id: 'action:signout',
        label: 'Sign out',
        hint: 'Action',
        icon: LogOut,
        group: 'Actions',
        run: onSignOut,
      },
    ],
    [navigate, onReplayIntro, onSignOut, pages, tutor],
  );

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return commands;
    const found = commands.filter((c) => `${c.label} ${c.hint}`.toLowerCase().includes(q));
    // Anything typed can go to the tutor as a question.
    if (canAsk && q.length > 2) {
      found.push({
        id: 'action:ask',
        label: `Ask the tutor: “${query.trim()}”`,
        hint: 'AI tutor',
        icon: Sparkles,
        group: 'Actions',
        run: () => tutor.send(query.trim()),
      });
    }
    return found;
  }, [commands, query, canAsk, tutor]);

  useEffect(() => setActive(0), [query]);

  // Global shortcuts.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing =
        e.target instanceof HTMLElement &&
        (e.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName));
      if ((e.key === 'k' && (e.metaKey || e.ctrlKey)) || (e.key === '/' && !typing)) {
        e.preventDefault();
        setExpanded(true);
        inputRef.current?.focus();
        setOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  /** Fold the pill back to the button. */
  const collapse = () => {
    setOpen(false);
    setExpanded(false);
    setQuery('');
    inputRef.current?.blur();
  };
  const expand = () => {
    setExpanded(true);
    setOpen(true);
    inputRef.current?.focus();
  };

  // Close on click outside.
  useEffect(() => {
    if (!expanded) return;
    const onDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) collapse();
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [expanded]);

  const choose = (c: Command | undefined) => {
    if (!c) return;
    collapse();
    c.run();
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setOpen(true);
      setActive((i) => (results.length ? (i + 1) % results.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((i) => (results.length ? (i - 1 + results.length) % results.length : 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      choose(results[active]);
    } else if (e.key === 'Escape') {
      collapse();
    }
  };

  const activeId = results[active] ? `${listId}-${results[active].id}` : undefined;
  let lastGroup = '';

  return (
    <div ref={rootRef} data-state={expanded ? 'open' : 'closed'} className="search-pill ml-auto">
      <div className="relative h-16 overflow-hidden rounded-full bg-surface shadow-float transition-shadow focus-within:shadow-focus-pill">
        <input
          ref={inputRef}
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-activedescendant={open ? activeId : undefined}
          aria-autocomplete="list"
          aria-label="Search anything"
          placeholder={canAsk ? 'Search or ask the tutor…' : 'Search anything…'}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onFocus={() => {
            setExpanded(true);
            setOpen(true);
          }}
          onBlur={(e) => {
            // Tabbing away from an empty pill folds it; with text in it, it waits.
            if (!query && !rootRef.current?.contains(e.relatedTarget as Node)) collapse();
          }}
          onKeyDown={onKeyDown}
          className="search-pill-input h-full w-full bg-transparent pl-6 pr-16 text-lg text-ink outline-none placeholder:text-ink-muted"
        />
        <button
          type="button"
          tabIndex={-1}
          aria-label={expanded && !query ? 'Close search' : 'Search'}
          onPointerDown={(e) => e.preventDefault() /* keep focus in the field */}
          onClick={() => {
            if (!expanded) expand();
            else if (query) choose(results[active]);
            else collapse();
          }}
          className="absolute right-2 top-2 grid size-12 place-items-center rounded-full bg-primary text-primary-foreground transition-transform duration-[var(--dur-micro)] active:scale-95"
        >
          <Search className="size-5" aria-hidden />
        </button>
      </div>

      {expanded && open && (
        <div
          ref={listGlass}
          className={cn(
            surface.pop,
            liquid.pop,
            'search-pill-list absolute inset-x-0 top-[calc(100%+12px)] z-50 overflow-hidden',
          )}
        >
          <ul
            id={listId}
            role="listbox"
            aria-label="Results"
            className="relative max-h-[420px] overflow-y-auto p-2"
          >
            {/* The highlight glides between results as you move through them. */}
            <SlidingIndicator
              active='[aria-selected="true"]'
              watch={`${active}|${query}|${results.length}`}
              scroll
              className="rounded-tile bg-surface-hover"
            />
            {results.length === 0 && (
              <li className="px-3 py-6 text-center text-md text-ink-muted">
                Nothing matches “{query}”.
              </li>
            )}
            {results.map((c, i) => {
              const header = c.group !== lastGroup;
              lastGroup = c.group;
              return (
                <li key={c.id} role="presentation">
                  {header && (
                    <p className="px-3 pb-1.5 pt-3 text-xs font-semibold uppercase tracking-[0.06em] text-ink-muted">
                      {c.group}
                    </p>
                  )}
                  <div
                    id={`${listId}-${c.id}`}
                    role="option"
                    aria-selected={i === active}
                    onPointerMove={() => setActive(i)}
                    onClick={() => choose(c)}
                    className={cn(
                      'relative flex cursor-pointer items-center gap-3 rounded-tile px-3 py-2.5',
                    )}
                  >
                    <span className="grid size-10 shrink-0 place-items-center rounded-full bg-accent-soft text-accent-deep">
                      {c.id === 'action:ask' ? (
                        <TutorOrb size={20} />
                      ) : (
                        <c.icon className="size-[18px]" aria-hidden />
                      )}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-base font-medium leading-5">{c.label}</span>
                      <span className="block text-sm text-ink-muted">{c.hint}</span>
                    </span>
                    <ArrowRight
                      className={cn(
                        'size-4 shrink-0 text-ink-muted transition-[opacity,translate] duration-[var(--dur-element)] ease-[var(--ease-out)]',
                        i === active ? 'translate-x-0 opacity-100' : '-translate-x-1.5 opacity-0',
                      )}
                      aria-hidden
                    />
                  </div>
                </li>
              );
            })}
          </ul>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line-soft px-5 py-3 text-xs text-ink-muted">
            <span className="flex items-center gap-1.5">
              <Kbd>↑</Kbd>
              <Kbd>↓</Kbd> to move
            </span>
            <span className="flex items-center gap-1.5">
              <Kbd>↵</Kbd> to open
            </span>
            <span className="flex items-center gap-1.5">
              <Kbd>{isMac ? '⌘' : 'Ctrl'}</Kbd>
              <Kbd>K</Kbd> from anywhere
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
