import {
  EVENT_LABEL,
  type ExamAttemptReview,
  type ExamEventItem,
  type ExamResponse,
  QUESTION_TYPE_LABEL,
} from '@ailab/contracts';
import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { ArrowLeft, CheckCircle2, Clock, ShieldAlert, XCircle } from 'lucide-react';
import { useState } from 'react';
import { marksLabel, minutesLabel, REASON_LABEL } from '@/components/exams/exam-meta';
import { actionError } from '@/components/review/review-parts';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  Dialog,
  DialogActions,
  DialogClose,
  DialogContent,
  DialogTrigger,
} from '@/components/ui/dialog';
import { FormField } from '@/components/ui/form-field';
import { Input, Textarea } from '@/components/ui/input';
import { BackLink, QueryView } from '@/components/ui/query-view';
import { Skeleton } from '@/components/ui/skeleton';
import { toast } from '@/components/ui/toast';
import { layout, surface, table, text } from '@/design/system';
import { formatDateTime, formatTime } from '@/lib/dates';
import { examQueries, useExtendAttempt, useGradeAttempt } from '@/lib/exams';
import { cn } from '@/lib/utils';

export const Route = createFileRoute('/_app/classes/$courseId/exams/$examId/attempts/$attemptId')({
  component: AttemptPage,
});

/** One student's attempt: answers against the key, marking, and what happened during it. */
function AttemptPage() {
  const { courseId, examId, attemptId } = Route.useParams();
  const q = useQuery(examQueries.attempt(attemptId));
  return (
    <div className={layout.stack}>
      <Link
        to="/classes/$courseId/exams/$examId"
        params={{ courseId, examId }}
        search={{ view: 'students' }}
      >
        <BackLink>
          <ArrowLeft className="size-4" aria-hidden /> All students
        </BackLink>
      </Link>
      <QueryView query={q} skeleton={<Skeleton className="h-96 rounded-card" />}>
        {(a) => <AttemptBody key={a.attemptId + a.status} a={a} />}
      </QueryView>
    </div>
  );
}

function AttemptBody({ a }: { a: ExamAttemptReview }) {
  const released = a.exam.status === 'RESULTS_RELEASED';
  const gradable = a.status === 'SUBMITTED' && !released;
  const [grades, setGrades] = useState<Record<string, { marks: string; feedback: string }>>(() =>
    Object.fromEntries(
      a.questions.map((q) => [
        q.id,
        {
          marks: q.awardedMarks != null ? String(q.awardedMarks) : '',
          feedback: q.feedback ?? '',
        },
      ]),
    ),
  );
  const grade = useGradeAttempt(a.attemptId);
  const changed = a.questions.filter((q) => {
    const g = grades[q.id]!;
    return (
      q.response &&
      (g.marks !== (q.awardedMarks != null ? String(q.awardedMarks) : '') ||
        g.feedback !== (q.feedback ?? ''))
    );
  });
  const save = () =>
    grade.mutate(
      {
        grades: changed.map((q) => ({
          questionId: q.id,
          marks: grades[q.id]!.marks === '' ? null : Number(grades[q.id]!.marks),
          feedback: grades[q.id]!.feedback.trim() || null,
        })),
      },
      {
        onSuccess: () => toast.success('Marks saved'),
        onError: (e) => toast.error(actionError(e)),
      },
    );
  const used =
    (Date.parse(a.submittedAt ?? new Date().toISOString()) - Date.parse(a.startedAt)) / 60_000;
  const counted = a.events.filter((e) => e.counted).length;

  return (
    <>
      <Card className={cn(layout.pad, 'flex flex-wrap items-start gap-4')}>
        <div className="min-w-0 flex-1 basis-64">
          <h2 className={text.title}>{a.student.name}</h2>
          <p className={cn(text.caption, 'mt-1')}>
            {a.student.registerNo ?? 'No register number'} · {a.exam.title}
          </p>
        </div>
        <ExtendDialog a={a} disabled={released} />
      </Card>

      <div className={cn('grid grid-cols-2 lg:grid-cols-4', layout.gap)}>
        <Fact label="Score" value={a.score != null ? `${a.score}/${a.exam.totalMarks}` : '—'} />
        <Fact
          label="Status"
          value={a.status === 'IN_PROGRESS' ? 'Writing' : REASON_LABEL[a.submitReason ?? 'STUDENT']}
        />
        <Fact label="Time used" value={minutesLabel(Math.max(1, Math.round(used)))} />
        <Fact
          label="Violations"
          value={`${a.violationCount}/${a.exam.maxViolations}`}
          danger={a.violationCount > 0}
        />
      </div>

      <div className={cn('grid items-start lg:grid-cols-[minmax(0,1fr)_340px]', layout.gap)}>
        <div className={layout.stack}>
          {a.questions.map((q) => {
            const auto = q.awardedMarks == null && q.autoMarks != null;
            const g = grades[q.id]!;
            return (
              <Card key={q.id} className={cn(layout.pad, 'grid gap-3')}>
                <div className="flex flex-wrap items-center gap-2">
                  <span className={text.rowTitle}>Question {q.number}</span>
                  <Badge tone="neutral">{QUESTION_TYPE_LABEL[q.type]}</Badge>
                  {q.studentNumber !== q.number && (
                    <span className={text.meta}>shown as {q.studentNumber}</span>
                  )}
                  <span className={cn(text.meta, 'ml-auto')}>{marksLabel(q.marks)}</span>
                </div>
                <p className="whitespace-pre-wrap">{q.prompt}</p>
                <AnswerView q={q} />
                {q.response && (gradable || q.awardedMarks != null || q.feedback) ? (
                  <div
                    className={cn(
                      surface.wellRow,
                      'grid items-start gap-3 p-3 sm:grid-cols-[8rem_1fr]',
                    )}
                  >
                    <FormField
                      id={`m-${q.id}`}
                      label={auto ? `Marks (auto: ${q.autoMarks})` : 'Marks'}
                    >
                      <Input
                        id={`m-${q.id}`}
                        type="number"
                        min={0}
                        max={q.marks}
                        step={0.5}
                        disabled={!gradable}
                        value={g.marks}
                        placeholder={q.autoMarks != null ? String(q.autoMarks) : ''}
                        onChange={(e) =>
                          setGrades((s) => ({ ...s, [q.id]: { ...g, marks: e.target.value } }))
                        }
                      />
                    </FormField>
                    <FormField id={`f-${q.id}`} label="Feedback">
                      <Textarea
                        id={`f-${q.id}`}
                        rows={1}
                        disabled={!gradable}
                        value={g.feedback}
                        onChange={(e) =>
                          setGrades((s) => ({ ...s, [q.id]: { ...g, feedback: e.target.value } }))
                        }
                      />
                    </FormField>
                  </div>
                ) : (
                  <p className={text.meta}>
                    {!q.response
                      ? 'Not answered · 0 marks'
                      : q.autoMarks != null
                        ? `Marked automatically · ${q.autoMarks}/${q.marks}`
                        : 'Waiting for marks'}
                  </p>
                )}
              </Card>
            );
          })}
          {gradable && (
            <div className="animate-swap sticky bottom-4 z-20 w-full">
              <div className={cn(surface.floatBar, 'flex items-center justify-between gap-3 p-4')}>
                <p className={text.bodyStrong} role="status">
                  {changed.length
                    ? `${changed.length} unsaved ${changed.length === 1 ? 'change' : 'changes'}`
                    : 'Marks are saved'}
                </p>
                <Button onClick={save} disabled={!changed.length || grade.isPending}>
                  {grade.isPending ? 'Saving…' : 'Save marks'}
                </Button>
              </div>
            </div>
          )}
        </div>

        <Card className={cn(layout.pad, 'lg:sticky lg:top-6')}>
          <h3 className={text.heading}>Timeline</h3>
          <p className={cn(text.caption, 'mt-1')}>{counted} counted · times from the server</p>
          <ol className="mt-4 grid gap-2.5">
            {a.events.map((e, i) => (
              <EventRow key={i} e={e} />
            ))}
          </ol>
          <p className={cn(text.meta, 'mt-4')}>
            Started {formatDateTime(a.startedAt)} · deadline {formatTime(a.deadlineAt)}
          </p>
        </Card>
      </div>
    </>
  );
}

function Fact({ label, value, danger }: { label: string; value: string; danger?: boolean }) {
  return (
    <Card className="p-4">
      <p className={text.label}>{label}</p>
      <p className={cn(text.heading, 'mt-2 tabular', danger && 'text-danger')}>{value}</p>
    </Card>
  );
}

function EventRow({ e }: { e: ExamEventItem }) {
  const d = e.detail;
  const extra =
    d.seconds != null
      ? ` · ${Math.round(d.seconds)} s`
      : d.length != null
        ? ` · ${d.length} characters`
        : d.key
          ? ` · ${d.key}`
          : d.minutes != null
            ? ` · ${d.minutes} min`
            : '';
  return (
    <li className="flex items-start gap-2.5">
      {e.counted ? (
        <ShieldAlert className="mt-0.5 size-4 shrink-0 text-danger" aria-label="Counted" />
      ) : (
        <Clock className="mt-0.5 size-4 shrink-0 text-ink-faint" aria-hidden />
      )}
      <span className="min-w-0 flex-1">
        <span className={cn('text-md', e.counted && 'font-semibold text-danger')}>
          {EVENT_LABEL[e.type] ?? e.type}
        </span>
        <span className={text.meta}>{extra}</span>
      </span>
      <time className={cn(text.meta, 'tabular')} dateTime={e.at}>
        {new Date(e.at).toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        })}
      </time>
    </li>
  );
}

function respText(r: ExamResponse | null, options: string[]) {
  if (!r) return null;
  if ('choice' in r) return options[r.choice] ?? '—';
  if ('choices' in r) return r.choices.map((c) => options[c]).join(', ') || '—';
  if ('text' in r) return r.text;
  if (typeof r.value === 'boolean') return r.value ? 'True' : 'False';
  return String(r.value);
}

function AnswerView({ q }: { q: ExamAttemptReview['questions'][number] }) {
  const a = q.answer;
  const r = q.response;
  if (q.options.length)
    return (
      <ul className="grid gap-1.5">
        {q.options.map((o, i) => {
          const right =
            !!a && (('choice' in a && a.choice === i) || ('choices' in a && a.choices.includes(i)));
          const picked =
            !!r && (('choice' in r && r.choice === i) || ('choices' in r && r.choices.includes(i)));
          return (
            <li
              key={i}
              className={cn(
                surface.wellRow,
                'flex items-center gap-2 px-3 py-2',
                picked && right && 'bg-success-soft text-success',
                picked && !right && 'bg-danger-soft text-danger',
              )}
            >
              {picked ? (
                right ? (
                  <CheckCircle2 className="size-4" aria-label="Chosen, correct" />
                ) : (
                  <XCircle className="size-4" aria-label="Chosen, wrong" />
                )
              ) : right ? (
                <CheckCircle2 className="size-4 text-success" aria-label="Correct answer" />
              ) : (
                <span className="size-4" />
              )}
              {o}
            </li>
          );
        })}
      </ul>
    );
  const shown = respText(r, q.options);
  return (
    <div className="grid gap-2">
      {q.type === 'CODE' ? (
        <pre className={cn(table.frame, 'whitespace-pre-wrap p-3 font-mono text-md')}>
          {shown ?? 'No answer'}
        </pre>
      ) : (
        <p
          className={cn(
            surface.wellRow,
            'whitespace-pre-wrap px-3 py-2',
            !shown && 'text-ink-muted',
          )}
        >
          {shown ?? 'No answer'}
        </p>
      )}
      {a && 'value' in a && (
        <p className={text.meta}>
          Key: {typeof a.value === 'boolean' ? (a.value ? 'True' : 'False') : a.value}
          {'tolerance' in a && a.tolerance ? ` (± ${a.tolerance})` : ''}
        </p>
      )}
      {a && 'accepted' in a && <p className={text.meta}>Accepted: {a.accepted.join(', ')}</p>}
    </div>
  );
}

function ExtendDialog({ a, disabled }: { a: ExamAttemptReview; disabled: boolean }) {
  const [open, setOpen] = useState(false);
  const [minutes, setMinutes] = useState('10');
  const [reason, setReason] = useState('');
  const extend = useExtendAttempt(a.attemptId);
  const reopening = a.status === 'SUBMITTED';
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" disabled={disabled}>
          <Clock aria-hidden /> {reopening ? 'Reopen' : 'Give more time'}
        </Button>
      </DialogTrigger>
      <DialogContent
        title={reopening ? 'Reopen this attempt?' : 'Give more time?'}
        description={
          reopening
            ? 'The student can carry on from where they stopped, for the minutes you give. Their violation count starts again; the log keeps everything.'
            : 'The minutes are added to this student’s deadline.'
        }
      >
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            extend.mutate(
              { minutes: Number(minutes), reason },
              {
                onSuccess: () => {
                  toast.success(reopening ? 'Attempt reopened' : 'Time added');
                  setOpen(false);
                },
                onError: (err) => toast.error(actionError(err)),
              },
            );
          }}
        >
          <FormField id="extend-min" label="Minutes">
            <Input
              id="extend-min"
              type="number"
              min={1}
              max={240}
              value={minutes}
              onChange={(e) => setMinutes(e.target.value)}
            />
          </FormField>
          <FormField id="extend-reason" label="Reason" hint="Kept in the audit log.">
            <Input
              id="extend-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Power cut in the lab"
            />
          </FormField>
          <DialogActions>
            <DialogClose asChild>
              <Button type="button" variant="outline">
                Cancel
              </Button>
            </DialogClose>
            <Button type="submit" disabled={extend.isPending || reason.trim().length < 3}>
              {reopening ? 'Reopen' : 'Add time'}
            </Button>
          </DialogActions>
        </form>
      </DialogContent>
    </Dialog>
  );
}
