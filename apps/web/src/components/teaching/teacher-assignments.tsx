import type { TeacherAssignmentItem } from '@ailab/contracts';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { FileText, NotebookPen, Plus, ScanSearch, Type } from 'lucide-react';
import { CourseTag } from '@/components/learning/course-tag';
import { Markdown } from '@/components/learning/markdown';
import { PdfViewer } from '@/components/files/pdf-viewer';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog, DialogContent, DialogTrigger } from '@/components/ui/dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { IconTile } from '@/components/ui/icon-tile';
import { QueryView } from '@/components/ui/query-view';
import { Skeleton } from '@/components/ui/skeleton';
import { layout, surface, text } from '@/design/system';
import { formatDateTime } from '@/lib/dates';
import { teacherQueries } from '@/lib/teacher';
import { cn } from '@/lib/utils';

/** The teacher's Assignments page: what they have set, and a way to set a new one. */
export function TeacherAssignments() {
  const q = useQuery(teacherQueries.assignments());
  return (
    <QueryView query={q} skeleton={<Skeleton className="h-96 rounded-card" />}>
      {(d) => (
        <div className={cn('stagger', layout.stack)}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className={text.caption}>
              {d.assignments.length
                ? `${d.assignments.length} set across ${d.courses.length} ${d.courses.length === 1 ? 'course' : 'courses'}`
                : 'Nothing set yet'}
            </p>
            {d.courses.length > 0 && (
              <Button asChild>
                <Link to="/assignments/new">
                  <Plus aria-hidden /> New assignment
                </Link>
              </Button>
            )}
          </div>
          {d.assignments.length ? (
            <Card className="p-3">
              <ul className="stagger-inner">
                {d.assignments.map((a) => (
                  <Row key={a.id} a={a} />
                ))}
              </ul>
            </Card>
          ) : (
            <EmptyState
              icon={NotebookPen}
              title={d.courses.length ? 'Set your first assignment' : 'No courses yet'}
              description={
                d.courses.length
                  ? 'Upload a question paper as a PDF or type the questions. Your students are told straight away.'
                  : 'Assignments can be set once you are added to a course as its teacher.'
              }
              action={
                d.courses.length > 0 && (
                  <Button asChild>
                    <Link to="/assignments/new">
                      <Plus aria-hidden /> New assignment
                    </Link>
                  </Button>
                )
              }
            />
          )}
        </div>
      )}
    </QueryView>
  );
}

function Row({ a }: { a: TeacherAssignmentItem }) {
  const pdf = !!a.questionFile;
  return (
    <li className={cn(surface.row, 'flex flex-wrap items-center gap-4 px-4 py-3.5')}>
      <IconTile icon={pdf ? FileText : Type} tone={a.course.tint} />
      <div className="min-w-0 flex-1">
        <p className={cn(text.rowTitle, 'truncate')}>{a.title}</p>
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
          <CourseTag course={a.course} />
          <span className={text.meta}>{a.module.title}</span>
          <span className={text.meta}>Due {formatDateTime(a.dueAt)}</span>
          <span className={text.meta}>{a.maxMarks} marks</span>
        </div>
      </div>
      <span className={cn(text.meta, 'tabular')}>
        <span className="font-semibold text-ink">{a.submitted}</span>/{a.enrolled} submitted
      </span>
      {a.submitted >= 2 && (
        <Button asChild variant="ghost" size="sm">
          <Link
            to="/integrity/$source/$taskId"
            params={{ source: 'assignment', taskId: a.id }}
            title="Check for shared work"
          >
            <ScanSearch aria-hidden /> Similarity
          </Link>
        </Button>
      )}
      <Dialog>
        <DialogTrigger asChild>
          <Button variant="outline" size="sm">
            {pdf ? 'View PDF' : 'View questions'}
          </Button>
        </DialogTrigger>
        <DialogContent
          title={a.title}
          description={`${a.course.title} · ${a.module.title}`}
          className="max-w-3xl"
        >
          {a.instructions && <Markdown source={a.instructions} className="mb-4" />}
          {a.questionFile && (
            <PdfViewer file={a.questionFile} title="Question paper" height="medium" />
          )}
        </DialogContent>
      </Dialog>
    </li>
  );
}
