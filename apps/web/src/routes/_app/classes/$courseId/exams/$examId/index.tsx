import { QUESTION_TYPE_LABEL, type ExamMonitor, type TeacherExam } from '@ailab/contracts';
import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import {
  ArrowLeft,
  CheckCircle2,
  ChevronRight,
  ClipboardCheck,
  Lock,
  MoreHorizontal,
  PenLine,
  Send,
  ShieldAlert,
  Trash2,
  Undo2,
} from 'lucide-react';
import { useState } from 'react';
import { ExamBuilder } from '@/components/exams/exam-builder';
import {
  examPhase,
  marksLabel,
  minutesLabel,
  PHASE_LOOK,
  REASON_LABEL,
} from '@/components/exams/exam-meta';
import { actionError } from '@/components/review/review-parts';
import { ConfirmDialog } from '@/components/teaching/confirm-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { EmptyState } from '@/components/ui/empty-state';
import { BackLink, QueryView } from '@/components/ui/query-view';
import { Segmented } from '@/components/ui/segmented';
import { Skeleton } from '@/components/ui/skeleton';
import { StatCard } from '@/components/ui/stat-card';
import { toast } from '@/components/ui/toast';
import { layout, surface, table, text } from '@/design/system';
import { formatDateTime, formatTime } from '@/lib/dates';
import {
  examQueries,
  useDeleteExam,
  usePublishExam,
  useReleaseExam,
  useUnpublishExam,
  useUpdateExam,
} from '@/lib/exams';
import { cn } from '@/lib/utils';

type View = 'students' | 'paper';

export const Route = createFileRoute('/_app/classes/$courseId/exams/$examId/')({
  validateSearch: (s: Record<string, unknown>): { view?: View } =>
    s.view === 'paper' || s.view === 'students' ? { view: s.view } : {},
  component: ExamPage,
});

/** One exam: who is writing and how they did, and the paper itself. */
function ExamPage() {
  const { courseId, examId } = Route.useParams();
  const q = useQuery(examQueries.exam(examId));
  return (
    <div className={layout.stack}>
      <Link to="/classes/$courseId/exams" params={{ courseId }}>
        <BackLink>
          <ArrowLeft className="size-4" aria-hidden /> Exams
        </BackLink>
      </Link>
      <QueryView query={q} skeleton={<Skeleton className="h-96 rounded-card" />}>
        {(exam) => <ExamBody exam={exam} />}
      </QueryView>
    </div>
  );
}

function ExamBody({ exam }: { exam: TeacherExam }) {
  const { courseId } = Route.useParams();
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const phase = examPhase(exam);
  const view: View = search.view ?? (phase === 'draft' ? 'paper' : 'students');
  const look = PHASE_LOOK[phase];
  const publish = usePublishExam();
  const unpublish = useUnpublishExam();
  const release = useReleaseExam();
  const del = useDeleteExam();
  const [confirm, setConfirm] = useState<'publish' | 'release' | 'delete' | null>(null);
  const component = exam.components.find((c) => c.key === exam.marksComponent);

  return (
    <>
      <Card className={cn(layout.pad, 'flex flex-wrap items-start gap-4')}>
        <div className="min-w-0 flex-1 basis-72">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className={text.title}>{exam.title}</h2>
            <Badge tone={look.tone}>{look.label}</Badge>
          </div>
          <p className={cn(text.caption, 'mt-1')}>
            {formatDateTime(exam.opensAt)} to {formatDateTime(exam.closesAt)} ·{' '}
            {minutesLabel(exam.durationMinutes)} each · {exam.questionCount} questions ·{' '}
            {marksLabel(exam.totalMarks)}
            {component && ` · into ${component.label}`}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {phase === 'draft' && <Button onClick={() => setConfirm('publish')}>Publish</Button>}
          {phase === 'closed' && (
            <Button onClick={() => setConfirm('release')}>
              <CheckCircle2 aria-hidden /> Release results
            </Button>
          )}
          {!exam.locked && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" aria-label="More for this exam">
                  <MoreHorizontal aria-hidden />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {exam.status === 'PUBLISHED' && (
                  <DropdownMenuItem
                    onSelect={() =>
                      unpublish.mutate(exam.id, {
                        onSuccess: () => toast.success('Back to draft'),
                        onError: (e) => toast.error(actionError(e)),
                      })
                    }
                  >
                    <Undo2 aria-hidden /> Unpublish
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem tone="danger" onSelect={() => setConfirm('delete')}>
                  <Trash2 aria-hidden /> Delete
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </Card>

      {phase !== 'draft' && (
        <Segmented
          label="Show"
          value={view}
          onChange={(v) => void navigate({ search: { view: v }, replace: true })}
          options={[
            { value: 'students', label: 'Students' },
            { value: 'paper', label: 'Paper' },
          ]}
        />
      )}

      {view === 'students' && phase !== 'draft' ? (
        <Monitor examId={exam.id} live={phase === 'open' || phase === 'closed'} />
      ) : exam.locked ? (
        <PaperPreview exam={exam} />
      ) : (
        <PaperEditor exam={exam} />
      )}

      <ConfirmDialog
        open={confirm === 'publish'}
        onOpenChange={(o) => !o && setConfirm(null)}
        title="Publish this exam?"
        description={`Every student in the class is told now. It opens ${formatDateTime(exam.opensAt)}; once a student starts, the paper is locked.`}
        confirm="Publish"
        done="Exam published"
        onConfirm={() => publish.mutateAsync(exam.id)}
      />
      <ConfirmDialog
        open={confirm === 'release'}
        onOpenChange={(o) => !o && setConfirm(null)}
        title="Release results?"
        description={
          component
            ? `Students see their scores and answers, and each score is written into ${component.label} (out of ${component.max}). Marks can't be changed in the exam afterwards.`
            : "Students see their scores and answers. Marks can't be changed in the exam afterwards."
        }
        confirm="Release"
        done="Results released"
        onConfirm={() => release.mutateAsync(exam.id)}
      />
      <ConfirmDialog
        open={confirm === 'delete'}
        onOpenChange={(o) => !o && setConfirm(null)}
        title="Delete this exam?"
        description={`"${exam.title}" and its questions are removed for good. Nobody has started it.`}
        confirm="Delete"
        done="Exam deleted"
        onConfirm={() =>
          del
            .mutateAsync(exam.id)
            .then(() => navigate({ to: '/classes/$courseId/exams', params: { courseId } }))
        }
      />
    </>
  );
}

function PaperEditor({ exam }: { exam: TeacherExam }) {
  const update = useUpdateExam();
  return (
    <ExamBuilder
      key={exam.id}
      exam={exam}
      components={exam.components}
      saving={update.isPending}
      onSave={(draft) =>
        update.mutateAsync({ id: exam.id, ...draft }).then(() => toast.success('Exam saved'))
      }
    />
  );
}

/** The paper as written, with the key: read-only once students have started. */
function PaperPreview({ exam }: { exam: TeacherExam }) {
  return (
    <div className={layout.stack}>
      <p className={cn(text.caption, 'flex items-center gap-2')}>
        <Lock className="size-4" aria-hidden /> Students have started, so the paper is locked.
      </p>
      {exam.questions.map((q, i) => (
        <Card key={q.id} className={cn(layout.pad, 'grid gap-3')}>
          <div className="flex flex-wrap items-center gap-2">
            <span className={text.rowTitle}>Question {i + 1}</span>
            <Badge tone="neutral">{QUESTION_TYPE_LABEL[q.type]}</Badge>
            <span className={cn(text.meta, 'ml-auto')}>{marksLabel(q.marks)}</span>
          </div>
          <p className="whitespace-pre-wrap">{q.prompt}</p>
          <KeyView q={q} />
        </Card>
      ))}
    </div>
  );
}

export function KeyView({ q }: { q: TeacherExam['questions'][number] }) {
  const a = q.answer;
  if (q.options.length)
    return (
      <ul className="grid gap-1.5">
        {q.options.map((o, i) => {
          const right =
            !!a && (('choice' in a && a.choice === i) || ('choices' in a && a.choices.includes(i)));
          return (
            <li
              key={i}
              className={cn(
                surface.wellRow,
                'flex items-center gap-2 px-3 py-2',
                right && 'bg-success-soft text-success',
              )}
            >
              {right && <CheckCircle2 className="size-4" aria-label="Correct" />}
              {o}
            </li>
          );
        })}
      </ul>
    );
  if (!a) return <p className={text.meta}>Marked by you.</p>;
  if ('value' in a && typeof a.value === 'boolean')
    return <p className={text.meta}>Answer: {a.value ? 'True' : 'False'}</p>;
  if ('tolerance' in a)
    return (
      <p className={text.meta}>
        Answer: {a.value}
        {a.tolerance ? ` (± ${a.tolerance})` : ''}
      </p>
    );
  if ('accepted' in a) return <p className={text.meta}>Accepted: {a.accepted.join(', ')}</p>;
  return null;
}

const STATE_LOOK = {
  not_started: { label: 'Not started', tone: 'neutral' },
  in_progress: { label: 'Writing', tone: 'warning' },
  submitted: { label: 'Submitted', tone: 'success' },
} as const;

/** Live while students may be writing: refreshes every few seconds. */
function Monitor({ examId, live }: { examId: string; live: boolean }) {
  const q = useQuery(examQueries.monitor(examId, live));
  return (
    <QueryView query={q} skeleton={<Skeleton className="h-80 rounded-card" />}>
      {(m) => <MonitorBody m={m} />}
    </QueryView>
  );
}

function MonitorBody({ m }: { m: ExamMonitor }) {
  const { courseId } = Route.useParams();
  const navigate = useNavigate();
  const writing = m.rows.filter((r) => r.state === 'in_progress').length;
  const submitted = m.rows.filter((r) => r.state === 'submitted').length;
  const flagged = m.rows.filter((r) => r.violationCount > 0).length;
  const toMark = m.rows.filter((r) => r.needsReview).length;
  if (!m.rows.length)
    return <EmptyState icon={Lock} title="No students" description="Nobody is enrolled yet." />;
  return (
    <div className={layout.stack}>
      <div className={cn('grid grid-cols-2 sm:grid-cols-4', layout.gap)}>
        <StatCard icon={PenLine} tone="sand" label="Writing now" value={writing} />
        <StatCard
          icon={Send}
          tone="sage"
          label="Submitted"
          value={`${submitted}/${m.rows.length}`}
        />
        <StatCard icon={ShieldAlert} tone="clay" label="With violations" value={flagged} />
        <StatCard icon={ClipboardCheck} tone="blue" label="To mark" value={toMark} />
      </div>
      <div className={table.frame}>
        <table className={table.table}>
          <thead>
            <tr>
              <th className={table.th}>Student</th>
              <th className={table.th}>Status</th>
              <th className={cn(table.th, 'text-right')}>Answered</th>
              <th className={cn(table.th, 'text-right')}>Violations</th>
              <th className={cn(table.th, 'text-right')}>Score</th>
              <th className={table.th}>
                <span className="sr-only">Open</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {m.rows.map((r) => {
              const look = STATE_LOOK[r.state];
              const cells = (
                <>
                  <td className={table.td}>
                    {r.attemptId ? (
                      <Link
                        to="/classes/$courseId/exams/$examId/attempts/$attemptId"
                        params={{ courseId, examId: m.exam.id, attemptId: r.attemptId }}
                        className={cn(text.bodyStrong, 'hover:underline')}
                      >
                        {r.student.name}
                      </Link>
                    ) : (
                      <span className={text.bodyStrong}>{r.student.name}</span>
                    )}
                    <span className={cn(text.meta, 'block')}>{r.student.registerNo ?? '—'}</span>
                  </td>
                  <td className={table.td}>
                    <span className="flex flex-wrap items-center gap-2">
                      <Badge tone={look.tone}>
                        {r.online && (
                          <span className="size-1.5 rounded-full bg-success" aria-label="Online" />
                        )}
                        {look.label}
                      </Badge>
                      {r.submitReason && r.submitReason !== 'STUDENT' && (
                        <span className={text.meta}>{REASON_LABEL[r.submitReason]}</span>
                      )}
                      {r.state === 'in_progress' && r.deadlineAt && (
                        <span className={text.meta}>until {formatTime(r.deadlineAt)}</span>
                      )}
                    </span>
                  </td>
                  <td className={cn(table.td, 'text-right tabular')}>
                    {r.state === 'not_started' ? '—' : `${r.answered}/${m.exam.questionCount}`}
                  </td>
                  <td
                    className={cn(
                      table.td,
                      'text-right tabular',
                      r.violationCount > 0 && 'font-semibold text-danger',
                    )}
                  >
                    {r.state === 'not_started'
                      ? '—'
                      : `${r.violationCount}/${m.exam.maxViolations}`}
                  </td>
                  <td className={cn(table.td, 'text-right tabular')}>
                    {r.needsReview ? (
                      <Badge tone="warning">To mark</Badge>
                    ) : r.score != null ? (
                      `${r.score}/${m.exam.totalMarks}`
                    ) : (
                      '—'
                    )}
                  </td>
                  <td className={cn(table.td, 'w-8')}>
                    {r.attemptId && <ChevronRight className="size-4 text-ink-faint" aria-hidden />}
                  </td>
                </>
              );
              return (
                <tr
                  key={r.student.id}
                  className={cn(r.attemptId && cn(table.row, 'cursor-pointer'))}
                  onClick={() =>
                    r.attemptId &&
                    void navigate({
                      to: '/classes/$courseId/exams/$examId/attempts/$attemptId',
                      params: { courseId, examId: m.exam.id, attemptId: r.attemptId },
                    })
                  }
                >
                  {cells}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
