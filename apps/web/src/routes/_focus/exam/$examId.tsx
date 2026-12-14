import type {
  ExamAttemptView,
  ExamPaperQuestion,
  ExamResponse,
  StudentExamLobby,
} from '@ailab/contracts';
import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Flag,
  Lock,
  Maximize,
  ShieldAlert,
  Timer,
  WifiOff,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { clock, formatWindow, marksLabel, minutesLabel } from '@/components/exams/exam-meta';
import {
  enterFullscreen,
  lastSessionKey,
  useExamSession,
} from '@/components/exams/use-exam-session';
import { actionError } from '@/components/review/review-parts';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog, DialogActions, DialogContent } from '@/components/ui/dialog';
import { Input, Textarea } from '@/components/ui/input';
import { QueryView } from '@/components/ui/query-view';
import { Skeleton } from '@/components/ui/skeleton';
import { toast } from '@/components/ui/toast';
import { surface, text } from '@/design/system';
import { examApi, examQueries } from '@/lib/exams';
import { cn } from '@/lib/utils';

export const Route = createFileRoute('/_focus/exam/$examId')({
  component: ExamMode,
});

/** Exam mode: the start screen, then the proctored paper in full screen, then the finish. */
function ExamMode() {
  const { examId } = Route.useParams();
  const q = useQuery({ ...examQueries.lobby(examId), refetchInterval: 30_000 });
  const [attempt, setAttempt] = useState<ExamAttemptView | null>(null);
  // Whether this browser went into full screen; without it, there is nothing to hold the student to.
  const [fsOk, setFsOk] = useState(false);
  return (
    <div className="min-h-dvh bg-page text-ink">
      {attempt ? (
        <Paper attempt={attempt} fsOk={fsOk} />
      ) : (
        <div className="mx-auto grid min-h-dvh max-w-2xl place-items-center p-6">
          <QueryView query={q} skeleton={<Skeleton className="h-96 w-full rounded-panel" />}>
            {(lobby) => (
              <Lobby
                lobby={lobby}
                onStarted={(a, fs) => {
                  setFsOk(fs);
                  setAttempt(a);
                }}
              />
            )}
          </QueryView>
        </div>
      )}
    </div>
  );
}

/* ───────────── Start screen ───────────── */

function Lobby({
  lobby,
  onStarted,
}: {
  lobby: StudentExamLobby;
  onStarted: (a: ExamAttemptView, fullscreen: boolean) => void;
}) {
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(Date.now());
  const offset = useMemo(() => Date.parse(lobby.serverNow) - Date.now(), [lobby.serverNow]);
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);
  const opensIn = Date.parse(lobby.opensAt) - (now + offset);
  const resuming = lobby.state === 'in_progress';
  const canStart =
    lobby.state === 'open' || resuming || (lobby.state === 'upcoming' && opensIn <= 0);

  const start = async () => {
    setBusy(true);
    // Full screen needs this click; ask first, then start (or resume) on the server.
    const fs = await enterFullscreen();
    try {
      onStarted(await examApi.start(lobby.id, lastSessionKey(lobby.id)), fs);
    } catch (err) {
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
      toast.error(actionError(err));
      setBusy(false);
    }
  };

  const rules = [
    'The exam opens in full screen. Stay in it until you submit.',
    'Switching tabs or apps, leaving full screen, pressing Back, reloading and pasting count as violations.',
    lobby.violationAction === 'AUTO_SUBMIT'
      ? `At ${lobby.maxViolations} violations your answers are submitted automatically.`
      : `After ${lobby.maxViolations} violations your teacher is alerted.`,
    'Copying, right-clicking and shortcuts like print or save are blocked and logged.',
    'Answers save as you go. If your connection drops, keep writing: they are sent when it is back.',
    'The timer is the server’s. When it reaches zero, your answers are submitted, even if this page is closed.',
  ];

  return (
    <div className={cn(surface.panel, 'w-full p-8')}>
      <p className={text.overline}>
        {lobby.course.code} · {lobby.course.title}
      </p>
      <h1 className={cn(text.title, 'mt-2')}>{lobby.title}</h1>
      <dl className="mt-5 grid grid-cols-3 gap-3">
        <Fact label="Time" value={minutesLabel(lobby.durationMinutes)} />
        <Fact label="Questions" value={String(lobby.questionCount)} />
        <Fact label="Marks" value={String(lobby.totalMarks)} />
      </dl>
      <p className={cn(text.caption, 'mt-4')}>{formatWindow(lobby.opensAt, lobby.closesAt)}</p>

      {lobby.instructions && <p className="mt-5 whitespace-pre-wrap">{lobby.instructions}</p>}

      {lobby.state === 'submitted' || lobby.state === 'released' ? (
        <Done
          title="You have submitted this exam"
          body={
            lobby.state === 'released'
              ? 'Your result is out in the course.'
              : 'Results appear in the course once your teacher releases them.'
          }
          courseId={lobby.course.id}
        />
      ) : lobby.state === 'missed' ? (
        <Done
          title="This exam has closed"
          body="It can no longer be started."
          courseId={lobby.course.id}
        />
      ) : (
        <>
          <h2 className={cn(text.rowTitle, 'mt-6')}>Exam rules</h2>
          <ul className="mt-3 grid gap-2.5">
            {rules.map((r) => (
              <li key={r} className="flex gap-2.5">
                <ShieldAlert className="mt-0.5 size-4 shrink-0 text-ink-muted" aria-hidden />
                <span className="text-md">{r}</span>
              </li>
            ))}
          </ul>
          <label className={cn(surface.wellRow, 'mt-6 flex items-center gap-3 px-4 py-3')}>
            <input
              type="checkbox"
              className="size-4 accent-accent"
              checked={agreed}
              onChange={(e) => setAgreed(e.target.checked)}
            />
            <span className="text-md">I have read the rules and will keep to them.</span>
          </label>
          <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
            <Link
              to="/courses/$courseId/exams"
              params={{ courseId: lobby.course.id }}
              className={text.caption}
            >
              Not now
            </Link>
            <Button size="lg" disabled={!agreed || !canStart || busy} onClick={() => void start()}>
              <Maximize aria-hidden />
              {busy
                ? 'Starting…'
                : resuming
                  ? 'Resume exam'
                  : canStart
                    ? 'Start exam'
                    : `Opens in ${clock(opensIn)}`}
            </Button>
          </div>
        </>
      )}
    </div>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className={cn(surface.well, 'px-4 py-3')}>
      <dt className={text.label}>{label}</dt>
      <dd className={cn(text.heading, 'mt-1.5 tabular')}>{value}</dd>
    </div>
  );
}

function Done({ title, body, courseId }: { title: string; body: string; courseId: string }) {
  return (
    <div className={cn(surface.well, 'mt-6 grid justify-items-center gap-3 p-6 text-center')}>
      <CheckCircle2 className="size-8 text-success" aria-hidden />
      <p className={text.rowTitle}>{title}</p>
      <p className={text.caption}>{body}</p>
      <Button asChild variant="outline">
        <Link to="/courses/$courseId/exams" params={{ courseId }}>
          Back to the course
        </Link>
      </Button>
    </div>
  );
}

/* ───────────── The paper ───────────── */

function Paper({ attempt, fsOk }: { attempt: ExamAttemptView; fsOk: boolean }) {
  const s = useExamSession(attempt, fsOk);
  const qs = s.view.questions;
  const [index, setIndex] = useState(0);
  const [flags, setFlags] = useState<Set<string>>(new Set());
  const [reviewing, setReviewing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [left, setLeft] = useState(s.deadline - s.now());
  const q = qs[index]!;

  useEffect(() => {
    const id = window.setInterval(() => setLeft(s.deadline - s.now()), 250);
    return () => window.clearInterval(id);
  }, [s.deadline, s.now]);
  const warned = useMemo(() => new Set<number>(), []);
  useEffect(() => {
    for (const m of [5, 1])
      if (left <= m * 60_000 && left > 0 && !warned.has(m)) {
        warned.add(m);
        toast.error(`${m} minute${m === 1 ? '' : 's'} left`, {
          description: 'Your answers are submitted when the timer reaches zero.',
        });
      }
  }, [left, warned]);

  const answered = (id: string) => {
    const r = s.answers[id];
    if (!r) return false;
    if ('text' in r) return r.text.trim() !== '';
    if ('choices' in r) return r.choices.length > 0;
    return true;
  };
  const doneCount = qs.filter((x) => answered(x.id)).length;

  if (s.ended?.why === 'elsewhere')
    return (
      <EndScreen
        icon={<Lock className="size-8 text-ink-muted" aria-hidden />}
        title="This exam is open somewhere else"
        body="It was opened in another tab or device, so this one has stopped. Carry on there. Opening it in two places is recorded."
        courseId={s.view.course.id}
      />
    );
  if (s.ended?.why === 'submitted')
    return (
      <EndScreen
        icon={<CheckCircle2 className="size-8 text-success" aria-hidden />}
        title={
          s.ended.reason === 'VIOLATIONS'
            ? 'Your exam was submitted automatically'
            : s.ended.reason === 'TIME'
              ? 'Time is up: your exam was submitted'
              : 'Exam submitted'
        }
        body={
          s.ended.reason === 'VIOLATIONS'
            ? `The violation limit was reached. Everything you answered was saved and sent to your teacher, with the log.`
            : 'Your answers are with your teacher. Results appear in the course once they are released.'
        }
        courseId={s.view.course.id}
      />
    );

  const submit = async () => {
    setSubmitting(true);
    try {
      await s.submit();
    } catch (err) {
      toast.error(actionError(err));
      setSubmitting(false);
    }
  };
  const low = left < 5 * 60_000;
  const toggleFlag = () =>
    setFlags((f) => {
      const n = new Set(f);
      if (n.has(q.id)) n.delete(q.id);
      else n.add(q.id);
      return n;
    });

  return (
    <div className="flex min-h-dvh flex-col select-none">
      <header
        className={cn(
          surface.cardSolid,
          'm-3 mb-0 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-tile px-5 py-3',
        )}
      >
        <div className="min-w-0 flex-1">
          <p className={text.meta}>{s.view.course.code}</p>
          <p className={cn(text.bodyStrong, 'truncate')}>{s.view.title}</p>
        </div>
        {s.offline && (
          <Badge tone="warning">
            <WifiOff aria-hidden /> Offline · answers kept
          </Badge>
        )}
        <Badge
          tone={s.violations ? 'danger' : 'neutral'}
          aria-label={`${s.violations} of ${s.view.maxViolations} violations`}
        >
          <ShieldAlert aria-hidden /> {s.violations}/{s.view.maxViolations}
        </Badge>
        <span
          className={cn(
            'flex items-center gap-1.5 rounded-full px-3 py-1 text-lg font-semibold tabular',
            low ? 'bg-danger-soft text-danger' : 'bg-shell text-ink',
          )}
          role="timer"
          aria-label="Time left"
        >
          <Timer className="size-4" aria-hidden /> {clock(left)}
        </span>
        <Button onClick={() => setReviewing(true)}>Submit</Button>
      </header>

      <div className="grid flex-1 gap-3 p-3 md:grid-cols-[220px_minmax(0,1fr)]">
        <nav aria-label="Questions" className={cn(surface.cardSolid, 'h-max rounded-tile p-4')}>
          <p className={text.label}>
            {doneCount} of {qs.length} answered
          </p>
          <ol className="mt-3 grid grid-cols-5 gap-2">
            {qs.map((x, i) => (
              <li key={x.id}>
                <button
                  type="button"
                  onClick={() => setIndex(i)}
                  aria-current={i === index ? 'step' : undefined}
                  aria-label={`Question ${i + 1}${answered(x.id) ? ', answered' : ''}${flags.has(x.id) ? ', flagged' : ''}`}
                  className={cn(
                    'relative grid aspect-square w-full place-items-center rounded-lg border text-md font-semibold tabular transition-colors duration-[var(--dur-micro)]',
                    answered(x.id)
                      ? 'border-transparent bg-primary text-primary-foreground'
                      : 'border-line bg-surface text-ink hover:bg-surface-hover',
                    i === index && 'ring-[3px] ring-accent-soft',
                  )}
                >
                  {i + 1}
                  {flags.has(x.id) && (
                    <span className="absolute -right-1 -top-1 size-2.5 rounded-full bg-warning ring-2 ring-surface" />
                  )}
                </button>
              </li>
            ))}
          </ol>
          <p className={cn(text.meta, 'mt-4 flex items-center gap-2')}>
            <span className="size-2.5 rounded-full bg-warning" /> Flagged for review
          </p>
        </nav>

        <main className={cn(surface.cardSolid, 'flex flex-col rounded-tile')}>
          <div className="flex flex-wrap items-center gap-2 border-b border-line-soft px-6 py-4">
            <span className={text.rowTitle}>Question {index + 1}</span>
            <span className={text.meta}>
              of {qs.length} · {marksLabel(q.marks)}
            </span>
            <SaveNote state={s.saves[q.id]} />
          </div>
          <div className="flex-1 px-6 py-5" key={q.id}>
            <p className="whitespace-pre-wrap text-lg">{q.prompt}</p>
            <div className="mt-5">
              <AnswerInput q={q} value={s.answers[q.id] ?? null} onChange={s.answer} />
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line-soft px-6 py-4">
            <Button variant="outline" disabled={index === 0} onClick={() => setIndex(index - 1)}>
              <ArrowLeft aria-hidden /> Previous
            </Button>
            <Button
              variant={flags.has(q.id) ? 'soft' : 'ghost'}
              onClick={toggleFlag}
              aria-pressed={flags.has(q.id)}
            >
              <Flag aria-hidden /> {flags.has(q.id) ? 'Flagged' : 'Flag for review'}
            </Button>
            {index < qs.length - 1 ? (
              <Button onClick={() => setIndex(index + 1)}>
                Next <ArrowRight aria-hidden />
              </Button>
            ) : (
              <Button onClick={() => setReviewing(true)}>Review and submit</Button>
            )}
          </div>
        </main>
      </div>

      {fsOk && !s.fullscreen && (
        <div className="fixed inset-0 z-40 grid place-items-center bg-page p-6">
          <div
            className={cn(
              surface.panel,
              'grid max-w-md justify-items-center gap-4 p-8 text-center',
            )}
          >
            <Maximize className="size-8 text-ink-muted" aria-hidden />
            <p className={text.heading}>Return to full screen</p>
            <p className={text.caption}>
              The questions are hidden outside full screen. Leaving it was recorded.
            </p>
            <Button
              size="lg"
              onClick={() =>
                void enterFullscreen().then(
                  (ok) =>
                    ok ||
                    toast.error('Full screen was blocked. Press F11, or allow it for this site.'),
                )
              }
            >
              Back to the exam
            </Button>
          </div>
        </div>
      )}

      <Dialog open={!!s.warning} onOpenChange={(o) => !o && s.dismissWarning()}>
        <DialogContent
          title={`Violation ${s.warning?.count ?? 0} of ${s.view.maxViolations}`}
          description={`${s.warning?.label ?? ''}. This has been recorded and your teacher can see it.${
            s.view.violationAction === 'AUTO_SUBMIT'
              ? ` At ${s.view.maxViolations}, your exam is submitted automatically.`
              : ''
          }`}
        >
          <div className={cn(surface.wellRow, 'flex items-center gap-3 px-4 py-3')}>
            <AlertTriangle className="size-5 shrink-0 text-danger" aria-hidden />
            <span className="text-md">
              {fsOk
                ? 'Stay on this page, in full screen, until you submit.'
                : 'Stay on this page until you submit.'}
            </span>
          </div>
          <DialogActions>
            <Button onClick={s.dismissWarning}>Back to the exam</Button>
          </DialogActions>
        </DialogContent>
      </Dialog>

      <Dialog open={reviewing} onOpenChange={(o) => !submitting && setReviewing(o)}>
        <DialogContent
          title="Submit your exam?"
          description={`You have answered ${doneCount} of ${qs.length}. After submitting you can't change anything.`}
        >
          <ReviewList
            qs={qs}
            answered={answered}
            flags={flags}
            onJump={(i) => {
              setIndex(i);
              setReviewing(false);
            }}
          />
          <DialogActions>
            <Button variant="outline" disabled={submitting} onClick={() => setReviewing(false)}>
              Keep writing
            </Button>
            <Button disabled={submitting} onClick={() => void submit()}>
              {submitting ? 'Submitting…' : 'Submit exam'}
            </Button>
          </DialogActions>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function SaveNote({ state }: { state: 'saved' | 'saving' | 'unsaved' | undefined }) {
  if (!state) return null;
  return (
    <span className={cn(text.meta, 'ml-auto flex items-center gap-1.5')} role="status">
      {state === 'saved' ? (
        <>
          <Check className="size-4 text-success" aria-hidden /> Saved
        </>
      ) : state === 'saving' ? (
        'Saving…'
      ) : (
        'Not saved yet'
      )}
    </span>
  );
}

function ReviewList({
  qs,
  answered,
  flags,
  onJump,
}: {
  qs: ExamPaperQuestion[];
  answered: (id: string) => boolean;
  flags: Set<string>;
  onJump: (i: number) => void;
}) {
  const open = qs.map((q, i) => ({ q, i })).filter(({ q }) => !answered(q.id) || flags.has(q.id));
  if (!open.length)
    return (
      <p className={cn(surface.wellRow, 'flex items-center gap-2 px-4 py-3 text-md')}>
        <CheckCircle2 className="size-4 text-success" aria-hidden /> Every question is answered.
      </p>
    );
  return (
    <ul className="grid max-h-64 gap-1.5 overflow-y-auto">
      {open.map(({ q, i }) => (
        <li key={q.id}>
          <button
            type="button"
            onClick={() => onJump(i)}
            className={cn(
              surface.wellRow,
              'flex w-full items-center gap-2 px-4 py-2.5 text-left text-md hover:bg-surface-hover',
            )}
          >
            <span className="font-semibold tabular">Question {i + 1}</span>
            <span className="text-ink-muted">
              {!answered(q.id) ? 'Not answered' : ''}
              {!answered(q.id) && flags.has(q.id) ? ' · ' : ''}
              {flags.has(q.id) ? 'Flagged' : ''}
            </span>
            <ArrowRight className="ml-auto size-4 text-ink-faint" aria-hidden />
          </button>
        </li>
      ))}
    </ul>
  );
}

function AnswerInput({
  q,
  value,
  onChange,
}: {
  q: ExamPaperQuestion;
  value: ExamResponse | null;
  onChange: (id: string, r: ExamResponse | null, typing?: boolean) => void;
}) {
  if (q.type === 'SINGLE' || q.type === 'MULTIPLE') {
    const many = q.type === 'MULTIPLE';
    const picked = (i: number) =>
      !!value &&
      (('choice' in value && value.choice === i) ||
        ('choices' in value && value.choices.includes(i)));
    return (
      <fieldset className="grid gap-2">
        <legend className={cn(text.label, 'mb-2')}>
          {many ? 'Choose all that apply' : 'Choose one'}
        </legend>
        {q.options.map((o) => {
          const on = picked(o.index);
          return (
            <label
              key={o.index}
              className={cn(
                'flex cursor-pointer items-center gap-3 rounded-tile border px-4 py-3 transition-colors duration-[var(--dur-micro)]',
                on ? 'border-accent bg-accent-soft' : 'border-line hover:bg-surface-hover',
              )}
            >
              <input
                type={many ? 'checkbox' : 'radio'}
                name={q.id}
                className="size-4 accent-accent"
                checked={on}
                onChange={() => {
                  if (!many) return onChange(q.id, { choice: o.index });
                  const now = value && 'choices' in value ? value.choices : [];
                  const next = on ? now.filter((c) => c !== o.index) : [...now, o.index];
                  onChange(q.id, next.length ? { choices: next } : null);
                }}
              />
              <span className="text-base">{o.text}</span>
            </label>
          );
        })}
      </fieldset>
    );
  }
  if (q.type === 'TRUE_FALSE')
    return (
      <div className="grid grid-cols-2 gap-3" role="radiogroup" aria-label="True or false">
        {[true, false].map((v) => {
          const on = !!value && 'value' in value && value.value === v;
          return (
            <button
              key={String(v)}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => onChange(q.id, { value: v })}
              className={cn(
                'rounded-tile border px-4 py-4 text-lg font-semibold transition-colors duration-[var(--dur-micro)]',
                on ? 'border-accent bg-accent-soft' : 'border-line hover:bg-surface-hover',
              )}
            >
              {v ? 'True' : 'False'}
            </button>
          );
        })}
      </div>
    );
  if (q.type === 'NUMERIC') {
    const v =
      value && 'value' in value && typeof value.value === 'number' ? String(value.value) : '';
    return (
      <Input
        type="number"
        step="any"
        inputMode="decimal"
        aria-label="Your answer"
        className="max-w-xs"
        defaultValue={v}
        onChange={(e) =>
          onChange(q.id, e.target.value === '' ? null : { value: Number(e.target.value) }, true)
        }
      />
    );
  }
  const t = value && 'text' in value ? value.text : '';
  return (
    <Textarea
      aria-label="Your answer"
      rows={q.type === 'CODE' ? 14 : 5}
      spellCheck={q.type !== 'CODE'}
      className={cn('select-text', q.type === 'CODE' && 'font-mono text-md')}
      placeholder={
        q.type === 'CODE'
          ? `Write your ${q.language ?? ''} code here`.replace('  ', ' ')
          : 'Type your answer'
      }
      defaultValue={t}
      onKeyDown={(e) => {
        if (q.type === 'CODE' && e.key === 'Tab') {
          e.preventDefault();
          const el = e.currentTarget;
          el.setRangeText('    ', el.selectionStart, el.selectionEnd, 'end');
          onChange(q.id, { text: el.value }, true);
        }
      }}
      onChange={(e) => onChange(q.id, { text: e.target.value }, true)}
    />
  );
}

function EndScreen({
  icon,
  title,
  body,
  courseId,
}: {
  icon: React.ReactNode;
  title: string;
  body: string;
  courseId: string;
}) {
  return (
    <div className="grid min-h-dvh place-items-center p-6">
      <div
        className={cn(surface.panel, 'grid max-w-md justify-items-center gap-4 p-8 text-center')}
      >
        {icon}
        <h1 className={text.heading}>{title}</h1>
        <p className={text.caption}>{body}</p>
        <Button asChild>
          <Link to="/courses/$courseId/exams" params={{ courseId }}>
            Back to the course
          </Link>
        </Button>
      </div>
    </div>
  );
}
