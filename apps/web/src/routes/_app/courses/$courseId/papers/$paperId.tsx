import type { QuestionPaperDetail } from '@ailab/contracts';
import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { ArrowLeft, Clock, ExternalLink, FileQuestion } from 'lucide-react';
import { PdfViewer } from '@/components/files/pdf-viewer';
import { CourseTag } from '@/components/learning/course-tag';
import { EXAM_LOOK, paperDate, paperDuration } from '@/components/learning/exam-meta';
import { Markdown } from '@/components/learning/markdown';
import { PaperRow } from '@/components/learning/paper-row';
import { PageHeader } from '@/components/shell/page-header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { DetailList } from '@/components/ui/detail-list';
import { BackLink, QueryView } from '@/components/ui/query-view';
import { Skeleton } from '@/components/ui/skeleton';
import { layout, text, tint } from '@/design/system';
import { studentQueries } from '@/lib/student';
import { cn } from '@/lib/utils';

/** One question paper, readable on screen, with the original PDF when there is one. */
export const Route = createFileRoute('/_app/courses/$courseId/papers/$paperId')({
  component: PaperPage,
});

function PaperPage() {
  const { courseId, paperId } = Route.useParams();
  const q = useQuery(studentQueries.paper(paperId));
  return (
    <>
      <PageHeader
        eyebrow={
          <Link to="/courses/$courseId/papers" params={{ courseId }}>
            <BackLink>
              <ArrowLeft className="size-4" aria-hidden /> {q.data?.course.title ?? 'Course'} ·
              Question papers
            </BackLink>
          </Link>
        }
        title={q.data?.title ?? 'Question paper'}
        subtitle={q.data ? `${q.data.course.title} · ${paperDate(q.data)}` : undefined}
      />
      <QueryView query={q} skeleton={<Skeleton className="h-[480px] rounded-card" />}>
        {(p) => <PaperBody p={p} />}
      </QueryView>
    </>
  );
}

function PaperBody({ p }: { p: QuestionPaperDetail }) {
  const look = EXAM_LOOK[p.kind];
  return (
    <div className={cn('stagger grid grid-cols-1 lg:grid-cols-12', layout.gap)}>
      <Card className="p-7 sm:p-10 lg:col-span-8">
        <div className="mb-8 flex flex-wrap items-center gap-3">
          <CourseTag course={p.course} link />
          <span
            className={cn(
              'inline-flex h-6 items-center rounded-full px-2.5 text-xs font-semibold',
              tint[look.tone],
            )}
          >
            {look.label}
          </span>
          <span className={cn(text.meta, 'inline-flex items-center gap-1.5')}>
            <Clock className="size-3.5" aria-hidden /> {paperDuration(p.durationMinutes)}
          </span>
          <span className={text.meta}>{p.maxMarks} marks</span>
        </div>
        {p.file && <PdfViewer file={p.file} title={p.title} />}
        {p.body && (
          <article className={cn('mx-auto max-w-[68ch]', p.file && 'mt-6')}>
            <Markdown source={p.body} />
          </article>
        )}
      </Card>

      <div className={cn('lg:col-span-4', layout.stack)}>
        <Card tilt="right">
          <CardHeader>
            <CardTitle>About this paper</CardTitle>
          </CardHeader>
          <CardContent>
            <DetailList
              items={[
                { label: 'Exam', value: look.label },
                { label: 'Held on', value: paperDate(p) },
                { label: 'Duration', value: paperDuration(p.durationMinutes) },
                { label: 'Maximum marks', value: p.maxMarks },
              ]}
            />
            {p.fileUrl && (
              <Button asChild variant="outline" className="mt-5 w-full">
                <a href={p.fileUrl} target="_blank" rel="noreferrer noopener">
                  Open the original (PDF) <ExternalLink aria-hidden />
                </a>
              </Button>
            )}
          </CardContent>
        </Card>
        {p.others.length > 0 && (
          <Card>
            <CardHeader>
              <CardTitle>More papers</CardTitle>
            </CardHeader>
            <CardContent>
              <ul className="-mx-2">
                {p.others.map((o) => (
                  <li key={o.id}>
                    <PaperRow courseId={p.course.id} p={o} compact />
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        )}
        {!p.others.length && (
          <Card className="flex items-center gap-3 p-6">
            <FileQuestion className="size-5 text-ink-muted" aria-hidden />
            <p className={text.caption}>This is the only paper for this course so far.</p>
          </Card>
        )}
      </div>
    </div>
  );
}
