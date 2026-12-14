import type { StudentExamItem, StudentExamResult } from '@ailab/contracts';
import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { CheckCircle2, Timer, XCircle } from 'lucide-react';
import { useState } from 'react';
import {
  formatWindow,
  marksLabel,
  minutesLabel,
  REASON_LABEL,
  STUDENT_STATE_LOOK,
} from '@/components/exams/exam-meta';
import { useCourse } from '@/components/learning/course-sections';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { IconTile } from '@/components/ui/icon-tile';
import { QueryView } from '@/components/ui/query-view';
import { Skeleton } from '@/components/ui/skeleton';
import { layout, surface, text } from '@/design/system';
import { examQueries } from '@/lib/exams';
import { cn } from '@/lib/utils';

export const Route = createFileRoute('/_app/courses/$courseId/_course/exams')({
  component: ExamsSection,
});

/** The course's online exams: what's coming, what's open now, and results once released. */
function ExamsSection() {
  const c = useCourse();
  const q = useQuery(examQueries.courseExams(c.id));
  const [result, setResult] = useState<string | null>(null);
  return (
    <QueryView query={q} skeleton={<Skeleton className="h-80 rounded-card" />}>
      {(exams) =>
        exams.length ? (
          <div className={cn('stagger', layout.stack)}>
            {exams.map((e) => (
              <ExamCard key={e.id} e={e} onResult={() => setResult(e.id)} />
            ))}
            <ResultDialog examId={result} onClose={() => setResult(null)} />
          </div>
        ) : (
          <Card className="p-3">
            <EmptyState
              icon={Timer}
              description="No exams yet. When your teacher schedules one, it appears here and you get a notification."
            />
          </Card>
        )
      }
    </QueryView>
  );
}

function ExamCard({ e, onResult }: { e: StudentExamItem; onResult: () => void }) {
  const look = STUDENT_STATE_LOOK[e.state];
  const live = e.state === 'open' || e.state === 'in_progress';
  return (
    <Card className={cn(layout.pad, 'flex flex-wrap items-center gap-4')}>
      <IconTile icon={Timer} tone={live ? 'sage' : 'blue'} />
      <div className="min-w-0 flex-1 basis-60">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className={text.rowTitle}>{e.title}</h3>
          <Badge tone={look.tone}>{look.label}</Badge>
        </div>
        <p className={cn(text.meta, 'mt-1')}>
          {formatWindow(e.opensAt, e.closesAt)} · {minutesLabel(e.durationMinutes)} ·{' '}
          {e.questionCount} questions · {marksLabel(e.totalMarks)}
        </p>
      </div>
      {e.state === 'released' && e.score != null && (
        <span className={cn(text.heading, 'tabular')}>
          {e.score}
          <span className={text.caption}>/{e.totalMarks}</span>
        </span>
      )}
      {live || e.state === 'upcoming' ? (
        <Button asChild variant={live ? 'default' : 'outline'}>
          <Link to="/exam/$examId" params={{ examId: e.id }}>
            {e.state === 'in_progress' ? 'Resume' : live ? 'Start' : 'Details'}
          </Link>
        </Button>
      ) : e.state === 'released' ? (
        <Button variant="outline" onClick={onResult}>
          View result
        </Button>
      ) : null}
    </Card>
  );
}

function ResultDialog({ examId, onClose }: { examId: string | null; onClose: () => void }) {
  const q = useQuery({ ...examQueries.result(examId ?? ''), enabled: !!examId });
  return (
    <Dialog open={!!examId} onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title={q.data?.title ?? 'Result'}
        description={
          q.data
            ? `${q.data.score} / ${q.data.totalMarks}${q.data.submitReason && q.data.submitReason !== 'STUDENT' ? ` · ${REASON_LABEL[q.data.submitReason]}` : ''}`
            : undefined
        }
        className="max-w-[640px]"
      >
        {q.data ? <ResultBody r={q.data} /> : <Skeleton className="h-64 rounded-tile" />}
      </DialogContent>
    </Dialog>
  );
}

function answerText(r: StudentExamResult['questions'][number]) {
  const x = r.response;
  if (!x) return 'Not answered';
  if ('choice' in x) return r.options[x.choice] ?? '—';
  if ('choices' in x) return x.choices.map((c) => r.options[c]).join(', ');
  if ('text' in x) return x.text || 'Not answered';
  return typeof x.value === 'boolean' ? (x.value ? 'True' : 'False') : String(x.value);
}

function keyText(r: StudentExamResult['questions'][number]) {
  const a = r.answer;
  if (!a) return null;
  if ('choice' in a) return r.options[a.choice];
  if ('choices' in a) return a.choices.map((c) => r.options[c]).join(', ');
  if ('value' in a)
    return typeof a.value === 'boolean' ? (a.value ? 'True' : 'False') : String(a.value);
  return null;
}

function ResultBody({ r }: { r: StudentExamResult }) {
  return (
    <ol className="grid max-h-[60vh] gap-3 overflow-y-auto pr-1">
      {r.questions.map((q) => {
        const full = q.awarded === q.marks;
        const key = keyText(q);
        return (
          <li key={q.number} className={cn(surface.wellRow, 'grid gap-1.5 p-4')}>
            <div className="flex items-start gap-2">
              {full ? (
                <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
              ) : (
                <XCircle className="mt-0.5 size-4 shrink-0 text-ink-faint" aria-hidden />
              )}
              <p className="min-w-0 flex-1 whitespace-pre-wrap text-md font-medium">
                {q.number}. {q.prompt}
              </p>
              <span className="text-md font-semibold tabular">
                {q.awarded ?? 0}/{q.marks}
              </span>
            </div>
            <p className={cn(text.meta, 'whitespace-pre-wrap pl-6')}>
              Your answer: {answerText(q)}
            </p>
            {key && !full && <p className={cn(text.meta, 'pl-6')}>Correct: {key}</p>}
            {q.feedback && <p className="pl-6 text-md">Feedback: {q.feedback}</p>}
          </li>
        );
      })}
    </ol>
  );
}
