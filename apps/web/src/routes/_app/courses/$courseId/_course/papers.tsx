import type { ExamKind, QuestionPaperItem } from '@ailab/contracts';
import { useQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { FileQuestion } from 'lucide-react';
import { type CSSProperties, useState } from 'react';
import { useCourse } from '@/components/learning/course-sections';
import { EXAM_LOOK } from '@/components/learning/exam-meta';
import { PaperRow } from '@/components/learning/paper-row';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { QueryView } from '@/components/ui/query-view';
import { Segmented } from '@/components/ui/segmented';
import { Skeleton } from '@/components/ui/skeleton';
import { layout, text } from '@/design/system';
import { studentQueries } from '@/lib/student';
import { cn } from '@/lib/utils';

/** Past exam papers for the course, newest first, grouped by year. */
export const Route = createFileRoute('/_app/courses/$courseId/_course/papers')({
  component: PapersSection,
});

function PapersSection() {
  const c = useCourse();
  const q = useQuery(studentQueries.papers(c.id));
  return (
    <QueryView query={q} skeleton={<Skeleton className="h-80 rounded-card" />}>
      {(papers) => <PaperList courseId={c.id} papers={papers} />}
    </QueryView>
  );
}

function PaperList({ courseId, papers }: { courseId: string; papers: QuestionPaperItem[] }) {
  const [filter, setFilter] = useState<'all' | ExamKind>('all');
  if (!papers.length) {
    return (
      <Card className="p-3">
        <EmptyState
          icon={FileQuestion}
          description="No question papers yet. Your teacher adds past papers here after each exam."
        />
      </Card>
    );
  }
  const kinds = (Object.keys(EXAM_LOOK) as ExamKind[]).filter((k) =>
    papers.some((p) => p.kind === k),
  );
  const shown = papers.filter((p) => filter === 'all' || p.kind === filter);
  const years = [...new Set(shown.map((p) => p.heldOn.slice(0, 4)))];

  return (
    <div className={cn('stagger', layout.stack)}>
      {kinds.length > 1 && (
        <div className="-mx-1 overflow-x-auto px-1 [scrollbar-width:none]">
          <Segmented
            label="Show"
            value={filter}
            onChange={setFilter}
            options={[
              { value: 'all', label: 'All' },
              ...kinds.map((k) => ({ value: k, label: EXAM_LOOK[k].label })),
            ]}
          />
        </div>
      )}
      {years.map((year) => (
        <Card key={year} className="p-3">
          <p className={cn(text.overline, 'px-3 pb-2 pt-3')}>{year}</p>
          <ul className="stagger-inner">
            {shown
              .filter((p) => p.heldOn.startsWith(year))
              .map((p, i) => (
                <li key={p.id} style={{ '--i': i } as CSSProperties}>
                  <PaperRow courseId={courseId} p={p} />
                </li>
              ))}
          </ul>
        </Card>
      ))}
    </div>
  );
}
