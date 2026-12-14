import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Navigate } from '@tanstack/react-router';
import { BookOpen } from 'lucide-react';
import { useState } from 'react';
import { CourseCard } from '@/components/learning/course-card';
import { PageHeader } from '@/components/shell/page-header';
import { EmptyState } from '@/components/ui/empty-state';
import { QueryView } from '@/components/ui/query-view';
import { Segmented } from '@/components/ui/segmented';
import { Skeleton } from '@/components/ui/skeleton';
import { layout, text } from '@/design/system';
import { studentQueries } from '@/lib/student';
import { cn } from '@/lib/utils';
import { useAuth } from '@/lib/auth-context';

export const Route = createFileRoute('/_app/courses/')({
  component: CoursesPage,
});

type Filter = 'all' | 'todo' | 'done';

function CoursesPage() {
  const { hasRole } = useAuth();
  if (hasRole('TEACHER') && !hasRole('STUDENT')) {
    return <Navigate to="/classes" replace />;
  }
  return <StudentCourses />;
}

function StudentCourses() {
  const q = useQuery(studentQueries.courses());
  const [filter, setFilter] = useState<Filter>('all');
  return (
    <>
      <PageHeader title="Courses" subtitle="Everything you're enrolled in this semester" />
      <QueryView
        query={q}
        skeleton={
          <div className={cn('grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3', layout.gap)}>
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-72 rounded-card" />
            ))}
          </div>
        }
      >
        {(courses) => {
          const shown = courses.filter((c) =>
            filter === 'todo' ? c.dueCount > 0 : filter === 'done' ? c.progress === 100 : true,
          );
          const avg = courses.length
            ? Math.round(courses.reduce((s, c) => s + c.progress, 0) / courses.length)
            : 0;
          return (
            <div className={cn('stagger', layout.stack)}>
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <Segmented
                  label="Show"
                  value={filter}
                  onChange={(v) => setFilter(v as Filter)}
                  options={[
                    { value: 'all', label: `All · ${courses.length}` },
                    { value: 'todo', label: 'With work to do' },
                    { value: 'done', label: 'Completed' },
                  ]}
                />
                <p className={text.caption}>
                  Average progress <span className="font-semibold text-ink tabular">{avg}%</span> ·{' '}
                  {courses.reduce((s, c) => s + (c.credits ?? 0), 0)} credits
                </p>
              </div>
              {shown.length ? (
                <div
                  className={cn(
                    'stagger-inner grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3',
                    layout.gap,
                  )}
                >
                  {shown.map((c, i) => (
                    <CourseCard key={c.id} course={c} tilt={i % 3 === 1 ? 'left' : undefined} />
                  ))}
                </div>
              ) : (
                <EmptyState
                  icon={BookOpen}
                  title={courses.length ? 'Nothing here' : 'No courses yet'}
                  description={
                    courses.length
                      ? 'No course matches this filter.'
                      : 'Once your department enrols you, your courses will appear here.'
                  }
                />
              )}
            </div>
          );
        }}
      </QueryView>
    </>
  );
}
