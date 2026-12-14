import type { AssignmentDetail } from '@ailab/contracts';
import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import {
  ArrowLeft,
  BadgeCheck,
  Check,
  CircleAlert,
  Clock3,
  History,
  Send,
  Trash2,
} from 'lucide-react';
import { useRef, useState } from 'react';
import { CourseTag } from '@/components/learning/course-tag';
import { DueChip } from '@/components/learning/due-chip';
import { ASSIGNMENT_LABEL } from '@/components/learning/labels';
import { Markdown } from '@/components/learning/markdown';
import { PdfPicker } from '@/components/files/pdf-picker';
import { PdfUploadFlow } from '@/components/files/pdf-upload-flow';
import { PdfViewer } from '@/components/files/pdf-viewer';
import { PageHeader } from '@/components/shell/page-header';
import { StatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { DetailList } from '@/components/ui/detail-list';
import {
  Dialog,
  DialogActions,
  DialogClose,
  DialogContent,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/input';
import { ProgressRing } from '@/components/ui/progress-ring';
import { BackLink, QueryView } from '@/components/ui/query-view';
import { SaveIndicator } from '@/components/ui/save-indicator';
import { Segmented } from '@/components/ui/segmented';
import { Skeleton } from '@/components/ui/skeleton';
import { UploadButton } from '@/components/ui/upload-button';
import { layout, surface, text } from '@/design/system';
import { ApiError } from '@/lib/api';
import { formatDateTime } from '@/lib/dates';
import { formatBytes, uploadPdf } from '@/lib/files';
import {
  studentQueries,
  useRefreshStudent,
  useWithdrawSubmission,
  useSaveDraft,
  useSubmitAssignment,
} from '@/lib/student';
import { useAutosave } from '@/lib/use-autosave';
import { cn, formatRelative } from '@/lib/utils';

export const Route = createFileRoute('/_app/assignments/$assignmentId')({
  component: AssignmentPage,
});

function AssignmentPage() {
  const { assignmentId } = Route.useParams();
  const q = useQuery(studentQueries.assignment(assignmentId));
  return (
    <>
      <PageHeader
        eyebrow={
          <Link to="/assignments">
            <BackLink>
              <ArrowLeft className="size-4" aria-hidden /> Assignments
            </BackLink>
          </Link>
        }
        title={q.data?.title ?? 'Assignment'}
        subtitle={q.data ? `${q.data.course.title} · ${q.data.module.title}` : undefined}
      />
      <QueryView
        query={q}
        skeleton={
          <div className={cn('grid grid-cols-1 lg:grid-cols-12', layout.gap)}>
            <Skeleton className="h-[420px] rounded-card lg:col-span-8" />
            <Skeleton className="h-72 rounded-card lg:col-span-4" />
          </div>
        }
      >
        {(a) => <AssignmentBody key={`${a.id}:${a.versions.length}`} a={a} />}
      </QueryView>
    </>
  );
}

function AssignmentBody({ a }: { a: AssignmentDetail }) {
  const late = a.latePolicy.penaltyPerDayPct;
  return (
    <div className={cn('stagger grid grid-cols-1 lg:grid-cols-12', layout.gap)}>
      <div className={cn('lg:col-span-8', layout.stack)}>
        {a.feedback && (a.state === 'RETURNED' ? <ReturnedNote a={a} /> : <Feedback a={a} />)}
        <Card className="p-7">
          <div className="mb-5 flex flex-wrap items-center gap-3">
            <CourseTag course={a.course} link />
            <StatusBadge status={ASSIGNMENT_LABEL[a.state]} />
            {a.state !== 'RELEASED' && a.state !== 'SUBMITTED' && <DueChip dueAt={a.dueAt} />}
          </div>
          <p className={text.overline}>Questions</p>
          {a.instructions && <Markdown source={a.instructions} className="mt-3" />}
          {a.questionFile && (
            <PdfViewer file={a.questionFile} title="Question paper" className="mt-4" />
          )}
        </Card>
        {a.canSubmit ? <Editor a={a} /> : <Submitted a={a} />}
      </div>

      <div className={cn('lg:col-span-4', layout.stack)}>
        <Card tilt="right">
          <CardHeader>
            <CardTitle>Details</CardTitle>
          </CardHeader>
          <CardContent>
            <DetailList
              items={[
                { label: 'Opens', value: formatDateTime(a.opensAt) },
                { label: 'Due', value: formatDateTime(a.dueAt) },
                {
                  label: 'Late work',
                  value:
                    a.cutoffAt === a.dueAt ? 'Not accepted' : `Until ${formatDateTime(a.cutoffAt)}`,
                },
                { label: 'Marks', value: a.maxMarks },
                { label: 'Attempts', value: a.maxAttempts },
              ]}
            />
            {late != null && a.cutoffAt !== a.dueAt && (
              <p className={cn(text.meta, 'mt-3 flex gap-2')}>
                <Clock3 className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                Late submissions lose {late}% per day, up to {a.latePolicy.maxPenaltyPct ?? late}%.
              </p>
            )}
          </CardContent>
        </Card>
        {a.versions.length > 0 && (
          <Card>
            <CardHeader>
              <CardTitle>Your versions</CardTitle>
            </CardHeader>
            <CardContent>
              <ul className="space-y-3">
                {[...a.versions].reverse().map((v) => (
                  <li key={v.versionNo} className="flex items-center gap-3">
                    <span className="grid size-9 shrink-0 place-items-center rounded-full bg-shell text-sm font-semibold">
                      v{v.versionNo}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className={cn(text.bodyStrong, 'block')}>
                        {formatDateTime(v.submittedAt)}
                      </span>
                      <span className={text.meta}>
                        {v.late ? 'Late' : 'On time'}
                        {v.file && ' · PDF'}
                      </span>
                    </span>
                    {a.canSubmit &&
                    a.canWithdraw &&
                    v.versionNo === a.versions.at(-1)?.versionNo ? (
                      <RemoveSubmission a={a} compact />
                    ) : (
                      <History className="size-4 text-ink-faint" aria-hidden />
                    )}
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}

/** The teacher sent the work back: their note, and the way to submit again below. */
function ReturnedNote({ a }: { a: AssignmentDetail }) {
  const f = a.feedback!;
  return (
    <Card className="p-7">
      <div className="flex flex-wrap items-center gap-3">
        <StatusBadge status="Returned" />
        <span className={text.meta}>
          {f.reviewer.fullName} · {formatRelative(f.releasedAt)}
        </span>
      </div>
      <p className="mt-4 whitespace-pre-wrap text-xl font-medium leading-8">“{f.feedback}”</p>
      <p className={cn(text.caption, 'mt-3')}>Make the changes and submit again below.</p>
    </Card>
  );
}

function Feedback({ a }: { a: AssignmentDetail }) {
  const f = a.feedback!;
  const pct = f.score != null ? Math.round((f.score / a.maxMarks) * 100) : 0;
  return (
    <div className="stage-bg flex flex-col gap-6 overflow-hidden rounded-card p-7 text-on-stage sm:flex-row sm:items-center">
      <ProgressRing
        value={pct}
        size={120}
        stroke={11}
        tone="on-stage"
        label={`Score ${f.score} of ${a.maxMarks}`}
      >
        <span className="text-center">
          <span className="block text-4xl font-semibold tabular">{f.score ?? '—'}</span>
          <span className="text-sm opacity-70">of {a.maxMarks}</span>
        </span>
      </ProgressRing>
      <div className="min-w-0">
        <p className="inline-flex items-center gap-2 text-sm font-medium opacity-80">
          <BadgeCheck className="size-4" aria-hidden /> Graded by {f.reviewer.fullName} ·{' '}
          {formatRelative(f.releasedAt)}
        </p>
        {f.feedback ? (
          <p className="mt-3 text-2xl font-medium leading-8">“{f.feedback}”</p>
        ) : (
          <p className="mt-3 text-xl">No written comment.</p>
        )}
      </div>
    </div>
  );
}

type Mode = 'PDF' | 'TEXT';

/** Where the answer is: write it here, or upload the finished work as a PDF. */
function Editor({ a }: { a: AssignmentDetail }) {
  const [mode, setMode] = useState<Mode>(a.draftBody.trim() ? 'TEXT' : 'PDF');
  const [body, setBody] = useState(a.draftBody);
  const [file, setFile] = useState<File | null>(null);
  const save = useSaveDraft(a.id);
  const auto = useAutosave(body, (b) => save.mutateAsync(b), { initialSavedAt: a.draftSavedAt });
  const words = body.trim().split(/\s+/).filter(Boolean).length;
  const ready = mode === 'PDF' ? !!file : !!body.trim();

  return (
    <Card className="p-7">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <p className={text.title}>Your answer</p>
        <Segmented
          label="How to answer"
          value={mode}
          onChange={setMode}
          options={[
            { value: 'PDF', label: 'Upload PDF' },
            { value: 'TEXT', label: 'Type answer' },
          ]}
        />
      </div>
      {a.state === 'RETURNED' && (
        <p className="mb-4 flex items-center gap-2 rounded-tile bg-warning-soft px-4 py-3 text-md text-warning">
          <CircleAlert className="size-4" aria-hidden /> Your teacher returned this for changes. Fix
          it and submit again.
        </p>
      )}
      {mode === 'PDF' ? (
        <div key="pdf" className="animate-swap w-full">
          <PdfPicker
            file={file}
            onChange={setFile}
            prompt="Choose your completed work (PDF)"
            status={file ? 'Ready to submit' : undefined}
          />
          <p className={cn(text.meta, 'mt-3')}>
            Scan or export your answers as one PDF. You can check it before it is sent.
          </p>
        </div>
      ) : (
        <div key="text" className="animate-swap w-full">
          <div className="mb-2 flex justify-end">
            <SaveIndicator state={auto.state} savedAt={auto.savedAt} />
          </div>
          <Textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Write your answer here. It saves as you type."
            className="min-h-80 text-lg leading-8"
            aria-label="Your answer"
          />
        </div>
      )}
      <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <span className={cn(text.meta, 'tabular')}>
          {mode === 'TEXT'
            ? `${words} ${words === 1 ? 'word' : 'words'}`
            : file
              ? `${file.name} · ${formatBytes(file.size)}`
              : 'No file chosen'}
        </span>
        <SubmitDialog a={a} mode={mode} body={body} file={file} disabled={!ready} />
      </div>
    </Card>
  );
}

type Phase =
  | { step: 'confirm'; error?: string }
  | { step: 'uploading'; progress: number }
  | { step: 'sending' }
  /** The server confirmed: the file drops into the tray before the seal takes over. */
  | { step: 'landed'; versionNo: number; late: boolean }
  | { step: 'done'; versionNo: number; late: boolean };

/**
 * Confirm, then send. A PDF rides the upload channel as it really uploads (PdfUploadFlow),
 * waits at the tray while the server checks it, and drops in only once the server confirms;
 * then success lands as a seal (the lab's Verified motion) before the page shows the
 * submitted version. The button follows the same request (UploadButton). One send at a time:
 * the button, the dialog and `inFlight` all refuse a second one.
 */
function SubmitDialog({
  a,
  mode,
  body,
  file,
  disabled,
}: {
  a: AssignmentDetail;
  mode: Mode;
  body: string;
  file: File | null;
  disabled: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [phase, setPhase] = useState<Phase>({ step: 'confirm' });
  const submit = useSubmitAssignment(a.id);
  const refresh = useRefreshStudent();
  const isLate = Date.now() > Date.parse(a.dueAt);
  const busy = phase.step === 'uploading' || phase.step === 'sending' || phase.step === 'landed';
  const inFlight = useRef(false);

  const send = async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    try {
      let fileId: string | undefined;
      if (mode === 'PDF' && file) {
        setPhase({ step: 'uploading', progress: 0 });
        fileId = (
          await uploadPdf(file, 'submission', (p) => setPhase({ step: 'uploading', progress: p }))
        ).id;
      }
      setPhase({ step: 'sending' });
      const r = await submit.mutateAsync(mode === 'PDF' ? { fileId } : { body });
      // Only now, with the server's answer: the file drops into the tray (and the button
      // turns into a check), then the seal lands, then the page shows the submitted version.
      setPhase({ step: 'landed', versionNo: r.versionNo, late: r.late });
      window.setTimeout(
        () => setPhase({ step: 'done', versionNo: r.versionNo, late: r.late }),
        mode === 'PDF' ? 950 : 450,
      );
      window.setTimeout(() => {
        setOpen(false);
        void refresh();
      }, 2700);
    } catch (e) {
      inFlight.current = false;
      const message = e instanceof ApiError ? e.message : "Couldn't submit. Try again.";
      setPhase({ step: 'confirm', error: message });
      throw e; // UploadButton drains its fill and shakes; the file slides back
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (busy || phase.step === 'done') return;
        setOpen(o);
        if (o) setPhase({ step: 'confirm' });
      }}
    >
      <DialogTrigger asChild>
        <Button size="lg" disabled={disabled}>
          <Send aria-hidden /> Submit
        </Button>
      </DialogTrigger>
      <DialogContent
        title={
          phase.step === 'done'
            ? 'Submitted'
            : isLate
              ? 'Submit late?'
              : mode === 'PDF'
                ? 'Submit your PDF?'
                : 'Submit your answer?'
        }
        description={
          phase.step === 'done'
            ? undefined
            : isLate
              ? `The due date has passed. This will be marked late${a.latePolicy.penaltyPerDayPct ? ` and may lose ${a.latePolicy.penaltyPerDayPct}% per day` : ''}.`
              : `You have ${a.maxAttempts === 1 ? 'one attempt' : `${a.maxAttempts} attempts`}. You can remove it and submit again until your teacher starts reviewing it.`
        }
      >
        {phase.step === 'done' ? (
          <SubmittedSeal versionNo={phase.versionNo} late={phase.late} />
        ) : (
          <>
            {mode === 'PDF' && file ? (
              <PdfUploadFlow
                file={file}
                state={
                  phase.step === 'uploading'
                    ? 'uploading'
                    : phase.step === 'sending'
                      ? 'saving'
                      : phase.step === 'landed'
                        ? 'done'
                        : 'error' in phase && phase.error
                          ? 'failed'
                          : 'ready'
                }
                progress={phase.step === 'uploading' ? phase.progress : 0}
                status={
                  phase.step === 'uploading'
                    ? `Uploading… ${Math.round(phase.progress * 100)}%`
                    : phase.step === 'sending'
                      ? 'Uploaded. Checking and saving your submission…'
                      : phase.step === 'landed'
                        ? 'Submitted successfully'
                        : 'error' in phase && phase.error
                          ? 'Not submitted. Your file is still here; try again.'
                          : 'Ready to send to your teacher'
                }
              />
            ) : (
              <div
                className={cn(
                  surface.well,
                  'max-h-40 overflow-y-auto whitespace-pre-wrap p-4 text-md leading-6',
                )}
              >
                {body}
              </div>
            )}
            {phase.step === 'confirm' && phase.error && (
              <p role="alert" className="mt-3 flex items-center gap-2 text-sm text-danger">
                <CircleAlert className="size-4" aria-hidden /> {phase.error}
              </p>
            )}
            <DialogActions>
              <DialogClose asChild>
                <Button variant="outline" disabled={busy}>
                  Keep editing
                </Button>
              </DialogClose>
              <UploadButton
                icon={Send}
                variant="default"
                onUpload={send}
                workingLabel={phase.step === 'uploading' ? 'Uploading…' : 'Submitting…'}
                doneLabel="Submitted"
              >
                Submit now
              </UploadButton>
            </DialogActions>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** The success moment: the check lands like a stamp with a soft ring (theme.css, seal). */
function SubmittedSeal({ versionNo, late }: { versionNo: number; late: boolean }) {
  return (
    <div className="flex flex-col items-center py-6 text-center" role="status">
      <span className="relative grid size-20 place-items-center">
        <span className="animate-seal-ring absolute inset-0 rounded-full bg-success" aria-hidden />
        <span className="animate-seal relative grid size-20 place-items-center rounded-full bg-success text-primary-foreground">
          <Check className="size-9" strokeWidth={2.5} aria-hidden />
        </span>
      </span>
      <p className={cn(text.heading, 'mt-5')}>Sent to your teacher</p>
      <p className={cn(text.caption, 'mt-1')}>
        Version {versionNo} · {late ? 'submitted late' : 'on time'}
      </p>
    </div>
  );
}

function Submitted({ a }: { a: AssignmentDetail }) {
  const last = a.versions.at(-1);
  return (
    <Card className="p-7">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className={text.title}>{last ? `Version ${last.versionNo}` : 'Your answer'}</p>
        {last && (
          <span className={text.meta}>
            Submitted {formatDateTime(last.submittedAt)}
            {last.late && <span className="font-medium text-warning"> · late</span>}
          </span>
        )}
      </div>
      {a.canWithdraw && (
        <div
          className={cn(
            surface.wellRow,
            'mb-5 flex flex-wrap items-center justify-between gap-3 px-4 py-3',
          )}
        >
          <p className={text.caption}>
            Uploaded the wrong file? You can remove it and submit again until your teacher starts
            reviewing it.
          </p>
          <RemoveSubmission a={a} />
        </div>
      )}
      {last ? (
        <>
          {last.file && <PdfViewer file={last.file} title="Your submission" height="medium" />}
          {last.textBody && (
            <p className={cn('whitespace-pre-wrap text-lg leading-8', last.file && 'mt-5')}>
              {last.textBody}
            </p>
          )}
        </>
      ) : (
        <p className={text.caption}>Nothing was submitted.</p>
      )}
      {a.blockedReason && (
        <p
          className={cn(
            text.caption,
            'mt-6 flex items-center gap-2 border-t border-line-soft pt-5',
          )}
        >
          <CircleAlert className="size-4" aria-hidden /> {a.blockedReason}
        </p>
      )}
    </Card>
  );
}

/**
 * Removes the latest submission after a confirm, so the student can upload a different PDF.
 * The attempt is given back; the page refreshes into the answer editor.
 */
function RemoveSubmission({ a, compact }: { a: AssignmentDetail; compact?: boolean }) {
  const [open, setOpen] = useState(false);
  const withdraw = useWithdrawSubmission(a.id);
  const last = a.versions.at(-1);
  const error =
    withdraw.error instanceof ApiError
      ? withdraw.error.message
      : withdraw.error
        ? 'Could not remove it. Try again.'
        : null;
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (withdraw.isPending) return;
        setOpen(o);
        if (o) withdraw.reset();
      }}
    >
      <DialogTrigger asChild>
        {compact ? (
          <Button variant="ghost" size="icon-sm" aria-label={`Remove version ${last?.versionNo}`}>
            <Trash2 aria-hidden />
          </Button>
        ) : (
          <Button variant="danger">
            <Trash2 aria-hidden /> Remove and re-upload
          </Button>
        )}
      </DialogTrigger>
      <DialogContent
        title="Remove your submission?"
        description={
          last?.file
            ? `Version ${last.versionNo} and its PDF (${last.file.filename}) will be deleted. You can then upload a new PDF before the deadline.`
            : `Version ${last?.versionNo} will be deleted. You can then submit again before the deadline.`
        }
      >
        {error && (
          <p className={cn(text.caption, 'flex items-center gap-2 text-danger')} role="alert">
            <CircleAlert className="size-4" aria-hidden /> {error}
          </p>
        )}
        <DialogActions>
          <DialogClose asChild>
            <Button variant="outline" disabled={withdraw.isPending}>
              Keep it
            </Button>
          </DialogClose>
          <Button
            variant="danger"
            disabled={withdraw.isPending}
            onClick={() => withdraw.mutate(undefined, { onSuccess: () => setOpen(false) })}
          >
            <Trash2 aria-hidden /> {withdraw.isPending ? 'Removing…' : 'Remove'}
          </Button>
        </DialogActions>
      </DialogContent>
    </Dialog>
  );
}
