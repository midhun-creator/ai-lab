import type { ExperimentDetail } from '@ailab/contracts';
import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import {
  ArrowLeft,
  CircleAlert,
  CloudUpload,
  Eraser,
  FlaskConical,
  Loader2,
  Lock,
  Play,
  SquareTerminal,
} from 'lucide-react';
import { type CSSProperties, useState } from 'react';
import { CodeEditor } from '@/components/learning/code-editor';
import { TutorChat } from '@/components/tutor/tutor-panel';
import { TutorRail } from '@/components/tutor/tutor-rail';
import { CourseTag } from '@/components/learning/course-tag';
import { LAB_LABEL } from '@/components/learning/labels';
import { LogoMark } from '@/components/logo';
import { StatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Kbd } from '@/components/ui/kbd';
import { PanelToggleIcon } from '@/components/ui/panel-toggle-icon';
import { QueryView } from '@/components/ui/query-view';
import { ResizeHandle, usePanelSize } from '@/components/ui/resize-handle';
import { SaveIndicator } from '@/components/ui/save-indicator';
import { Tooltip } from '@/components/ui/tooltip';
import { UploadButton } from '@/components/ui/upload-button';
import { surface, text } from '@/design/system';
import { ApiError } from '@/lib/api';
import { studentQueries, useRunCode, useSaveCode, useSubmitCode } from '@/lib/student';
import { useAutosave } from '@/lib/use-autosave';
import { cn } from '@/lib/utils';

export const Route = createFileRoute('/_focus/workspace/$experimentId')({
  component: WorkspacePage,
});

function WorkspacePage() {
  const { experimentId } = Route.useParams();
  const q = useQuery({ ...studentQueries.experiment(experimentId), staleTime: Infinity });
  return (
    <div className="flex h-dvh flex-col bg-page p-2 sm:p-3">
      <QueryView
        query={q}
        skeleton={
          <div className="grid h-full place-items-center">
            <LogoMark className="logo-pulse size-16" />
          </div>
        }
      >
        {(e) => <Workspace e={e} />}
      </QueryView>
    </div>
  );
}

type Line = { kind: 'cmd' | 'out' | 'err' | 'info'; text: string };

function Workspace({ e }: { e: ExperimentDetail }) {
  const [code, setCode] = useState(e.code.code);
  const [stdin, setStdin] = useState(e.tests[0]?.input ?? '');
  const [lines, setLines] = useState<Line[]>([
    {
      kind: 'info',
      text: `AI LAB workspace · ${e.language === 'python' ? 'Python 3' : e.language}`,
    },
    {
      kind: 'info',
      text: 'Press Run (⌘/Ctrl + Enter) to run your program against the input below.',
    },
  ]);
  const [briefOpen, setBriefOpen] = useState(true);
  const [tutorOpen, setTutorOpen] = useState(true);
  // Panel sizes you can drag; remembered on this browser.
  const brief = usePanelSize('lab.brief', 300, 220, 520);
  const tutor = usePanelSize('lab.tutor', 340, 280, 640);
  const terminal = usePanelSize('lab.terminal', 220, 120, 640);
  // Code is read-only while the teacher reviews it, and once it is verified.
  const locked = !e.review.editable;
  const save = useSaveCode(e.id);
  const run = useRunCode(e.id);
  const submit = useSubmitCode(e.id);
  const auto = useAutosave(code, (c) => save.mutateAsync(c), {
    enabled: !locked,
    initialSavedAt: e.code.updatedAt,
  });

  const doRun = async () => {
    await auto.flush();
    setLines((l) => [...l, { kind: 'cmd', text: `$ python3 main.py${stdin ? ' < input' : ''}` }]);
    try {
      await run.mutateAsync();
    } catch (err) {
      setLines((l) => [
        ...l,
        {
          kind: 'err',
          text: err instanceof ApiError ? err.message : 'The program could not be run.',
        },
      ]);
    }
  };
  // Rejects on failure too, so the button can show it; the console says why.
  const doSubmit = async () => {
    await auto.flush();
    try {
      const r = await submit.mutateAsync();
      setLines((l) => [
        ...l,
        {
          kind: 'info',
          text: `Submitted as version ${r.versionNo}. Your teacher will review it next.`,
        },
      ]);
    } catch (err) {
      setLines((l) => [
        ...l,
        { kind: 'err', text: err instanceof ApiError ? err.message : 'Could not submit.' },
      ]);
      throw err;
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col rounded-card bg-frame p-2 sm:p-3 lg:rounded-shell">
      {/* Top bar */}
      <header className="flex flex-wrap items-center gap-x-3 gap-y-2 px-2 pb-3 pt-1">
        <Tooltip label="Back to the experiment">
          <Button asChild variant="float" size="icon" aria-label="Back to the experiment">
            <Link
              to="/courses/$courseId/experiments/$experimentId"
              params={{ courseId: e.course.id, experimentId: e.id }}
            >
              <ArrowLeft aria-hidden />
            </Link>
          </Button>
        </Tooltip>
        <div className="min-w-0 flex-1 basis-[calc(100%-4rem)] sm:basis-auto">
          <p className={cn(text.meta, 'flex items-center gap-2')}>
            <CourseTag course={e.course} /> Experiment {e.number}
          </p>
          <h1 className={cn(text.heading, 'truncate')}>{e.title}</h1>
        </div>
        <SaveIndicator
          state={auto.state}
          savedAt={auto.savedAt}
          className="hidden md:inline-flex"
        />
        <StatusBadge
          className="hidden sm:inline-flex"
          status={
            locked
              ? LAB_LABEL[e.review.status]
              : e.code.status === 'PASSED'
                ? 'Ready to submit'
                : e.code.status === 'NOT_STARTED'
                  ? 'Not started'
                  : 'In progress'
          }
        />
        <UploadButton
          icon={CloudUpload}
          className="flex-1 sm:flex-none"
          onUpload={doSubmit}
          doneLabel="Sent for review"
          disabled={locked}
        >
          {e.review.status === 'CORRECTION_REQUESTED' ? 'Submit again' : 'Submit for review'}
        </UploadButton>
        <Button
          className="flex-1 sm:flex-none"
          onClick={() => void doRun()}
          loading={run.isPending}
          disabled={locked}
        >
          <Play aria-hidden /> Run
        </Button>
      </header>

      {locked && (
        <div className="mx-2 mb-3 flex items-center gap-3 rounded-tile bg-surface px-4 py-2.5 text-md">
          <Lock className="size-4 shrink-0 text-ink-muted" aria-hidden />
          <span>
            {e.review.status === 'VERIFIED'
              ? 'Your teacher verified this code. It is locked and counted.'
              : `Version ${e.review.versionNo} is with your teacher for code review. You can edit again if they ask for a correction.`}
          </span>
        </div>
      )}

      {!locked && !e.executionAvailable && (
        <div className="mx-2 mb-3 flex items-center gap-3 rounded-tile bg-warning-soft px-4 py-2.5 text-md text-warning">
          <CircleAlert className="size-4 shrink-0" aria-hidden />
          <span>
            <span className="font-semibold">The lab server isn't connected yet.</span> You can write
            and save code; running and submitting start working as soon as it's online.
          </span>
        </div>
      )}

      <div
        className="grid min-h-0 flex-1 gap-3 lg:grid-cols-[auto_auto_minmax(0,1fr)_auto_auto] lg:gap-0"
        style={{ '--tutor-w': `${tutorOpen ? tutor.size : 56}px` } as CSSProperties}
      >
        {/* Brief */}
        <aside
          className={cn(
            surface.card,
            // Opening and closing glide; dragging the edge follows the pointer with no lag.
            'hidden min-h-0 flex-col overflow-hidden transition-[width] duration-[var(--dur-slow)] ease-[var(--ease-out)] lg:flex [html[data-resizing]_&]:transition-none',
          )}
          style={{ width: briefOpen ? brief.size : 56 }}
        >
          {/* Closed, the label takes no room, so the toggle sits centred in the 56px strip
              (10 + 36 + 10). */}
          <div className="flex items-center p-2.5">
            <span
              className={cn(
                text.overline,
                'min-w-0 truncate transition-opacity duration-[var(--dur-element)]',
                briefOpen ? 'flex-1 pl-2.5 opacity-100' : 'w-0 flex-none opacity-0',
              )}
              aria-hidden={!briefOpen}
            >
              Brief
            </span>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={briefOpen ? 'Hide the brief' : 'Show the brief'}
              aria-expanded={briefOpen}
              title={briefOpen ? 'Hide the brief' : 'Show the brief'}
              onClick={() => setBriefOpen((o) => !o)}
            >
              <PanelToggleIcon open={briefOpen} />
            </Button>
          </div>
          {/* Kept in place while the panel closes, at its open width, so the text fades out
              instead of squeezing; hidden from focus and screen readers once closed. */}
          <div className="min-h-0 flex-1 overflow-hidden">
            <div
              inert={!briefOpen}
              className={cn(
                'h-full space-y-5 overflow-y-auto px-5 pb-5 transition-opacity duration-[var(--dur-element)]',
                briefOpen ? 'opacity-100 delay-100' : 'opacity-0',
              )}
              style={{ width: brief.size }}
            >
              <div>
                <p className={text.overline}>Aim</p>
                <p className={cn(text.body, 'mt-1.5')}>{e.aim}</p>
              </div>
              <div>
                <p className={text.overline}>Algorithm</p>
                <pre className={cn(text.caption, 'mt-1.5 whitespace-pre-wrap font-sans')}>
                  {e.algorithm}
                </pre>
              </div>
              <div>
                <p className={text.overline}>Visible tests</p>
                <div className="mt-2 space-y-2">
                  {e.tests.map((t) => (
                    <button
                      key={t.position}
                      type="button"
                      onClick={() => setStdin(t.input)}
                      className="w-full rounded-tile bg-shell/60 p-3 text-left transition-colors hover:bg-shell"
                    >
                      <span className="flex items-center justify-between">
                        <span className="text-sm font-semibold">Test {t.position}</span>
                        <span className="text-xs text-ink-muted">Use as input</span>
                      </span>
                      <pre className="mt-1 truncate font-mono text-xs text-ink-muted">
                        {t.input.replace(/\n/g, ' ⏎ ')}
                      </pre>
                    </button>
                  ))}
                  {e.hiddenTestCount > 0 && (
                    <p className={text.meta}>+ {e.hiddenTestCount} hidden, checked on submit</p>
                  )}
                </div>
              </div>
            </div>
          </div>
        </aside>

        {briefOpen ? (
          <ResizeHandle
            axis="x"
            label="Resize the brief"
            panel={brief}
            maxFromParent={() => (tutorOpen ? tutor.size : 56) + 440}
            className="hidden lg:flex"
          />
        ) : (
          <div className="hidden w-3 lg:block" aria-hidden />
        )}

        {/* Editor + terminal */}
        <section
          className="grid min-h-[60vh] min-w-0 grid-rows-[minmax(0,1fr)_auto_var(--term-h)] lg:min-h-0"
          style={{ '--term-h': `${terminal.size}px` } as CSSProperties}
        >
          <div className={cn(surface.cardSolid, 'flex min-h-0 flex-col overflow-hidden')}>
            <div className="flex items-center gap-2 border-b border-line-soft px-4 py-2.5">
              <span className="inline-flex items-center gap-2 rounded-full bg-shell px-3 py-1 font-mono text-sm">
                <FlaskConical className="size-3.5 text-accent" aria-hidden /> main.py
              </span>
              <span className="ml-auto hidden items-center gap-3 text-xs text-ink-muted sm:flex">
                <span>
                  <Kbd>⌘</Kbd> <Kbd>S</Kbd> save
                </span>
                <span>
                  <Kbd>⌘</Kbd> <Kbd>↵</Kbd> run
                </span>
              </span>
            </div>
            <CodeEditor
              value={code}
              onChange={setCode}
              onSave={() => void auto.flush()}
              onRun={() => void doRun()}
              readOnly={locked}
              label={`Code for experiment ${e.number}`}
              className="flex-1"
            />
          </div>

          <ResizeHandle
            axis="y"
            label="Resize the terminal"
            panel={terminal}
            invert
            maxFromParent={160}
          />

          <div className="flex min-h-0 flex-col overflow-hidden rounded-card bg-terminal text-terminal-ink">
            <div className="flex items-center gap-2 border-b border-terminal-ink/10 px-4 py-2">
              <SquareTerminal className="size-4 opacity-70" aria-hidden />
              <span className="text-sm font-medium">Terminal</span>
              <label className="ml-4 flex min-w-0 flex-1 items-center gap-2 text-xs opacity-80">
                <span className="shrink-0">Input</span>
                <input
                  value={stdin.replace(/\n/g, ' ⏎ ')}
                  onChange={(ev) => setStdin(ev.target.value.replace(/ ⏎ /g, '\n'))}
                  className="min-w-0 flex-1 rounded-full bg-terminal-ink/10 px-3 py-1 font-mono text-xs text-terminal-ink outline-none focus:bg-terminal-ink/15"
                  aria-label="Program input"
                />
              </label>
              <Tooltip label="Clear">
                <button
                  type="button"
                  aria-label="Clear the terminal"
                  onClick={() => setLines([])}
                  className="grid size-7 place-items-center rounded-full opacity-70 hover:bg-terminal-ink/10 hover:opacity-100"
                >
                  <Eraser className="size-3.5" aria-hidden />
                </button>
              </Tooltip>
            </div>
            <div
              className="min-h-0 flex-1 overflow-y-auto p-4 font-mono text-sm leading-6"
              aria-live="polite"
            >
              {lines.map((l, i) => (
                <div
                  key={i}
                  className={cn(
                    'whitespace-pre-wrap',
                    l.kind === 'cmd' && 'text-data-sage',
                    l.kind === 'err' && 'text-data-clay',
                    l.kind === 'info' && 'opacity-50',
                  )}
                >
                  {l.text}
                </div>
              ))}
              {run.isPending && (
                <div className="flex items-center gap-2 opacity-70">
                  <Loader2 className="size-3.5 animate-spin" aria-hidden /> running…
                </div>
              )}
            </div>
          </div>
        </section>

        {tutorOpen ? (
          <ResizeHandle
            axis="x"
            label="Resize the AI tutor"
            panel={tutor}
            invert
            maxFromParent={() => (briefOpen ? brief.size : 56) + 440}
            className="hidden lg:flex"
          />
        ) : (
          <div className="hidden w-3 lg:block" aria-hidden />
        )}

        {/* AI tutor: the same conversation as the sidebar, about this experiment. Folded away,
            it becomes a slim rail where the orb keeps watching. */}
        <aside
          className={cn(
            surface.card,
            'relative flex min-h-[480px] flex-col overflow-hidden transition-[width] duration-[var(--dur-slow)] ease-[var(--ease-out)] lg:min-h-0 lg:w-[var(--tutor-w)] [html[data-resizing]_&]:transition-none',
          )}
        >
          {/* Keeps its open width while the panel narrows, so it fades instead of squeezing;
              the conversation and your draft stay as they were. */}
          <div
            inert={!tutorOpen}
            className={cn(
              'flex h-full min-h-0 flex-col transition-[opacity,transform] duration-[var(--dur-element)] ease-[var(--ease-out)] lg:w-[var(--tutor-open-w)]',
              tutorOpen ? 'opacity-100 delay-100' : 'lg:translate-x-6 lg:opacity-0',
            )}
            style={{ '--tutor-open-w': `${tutor.size}px` } as CSSProperties}
          >
            <TutorChat
              experimentId={e.id}
              headerEnd={
                <Tooltip label="Hide the AI tutor" side="bottom">
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Hide the AI tutor"
                    aria-expanded={tutorOpen}
                    className="hidden lg:inline-flex"
                    onClick={() => setTutorOpen(false)}
                  >
                    <PanelToggleIcon open side="right" />
                  </Button>
                </Tooltip>
              }
            />
          </div>
          {!tutorOpen && (
            <TutorRail
              experimentId={e.id}
              onOpen={() => setTutorOpen(true)}
              className="absolute inset-y-0 left-0 hidden w-14 lg:flex"
            />
          )}
        </aside>
      </div>
    </div>
  );
}
