import { ASSESSMENT_SCHEMES } from '@ailab/contracts';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, Link, Outlet } from '@tanstack/react-router';
import {
  ArrowLeft,
  Calculator,
  FileQuestion,
  FileText,
  FlaskConical,
  LayoutGrid,
  ListChecks,
  Megaphone,
  Rows3,
  Settings2,
  ListTodo,
  Timer,
  UsersRound,
  type LucideIcon,
} from 'lucide-react';
import { PageHeader } from '@/components/shell/page-header';
import { Badge } from '@/components/ui/badge';
import { BackLink, QueryView } from '@/components/ui/query-view';
import { SectionPanel, SectionTabs } from '@/components/ui/section-tabs';
import { Skeleton } from '@/components/ui/skeleton';
import { layout, text } from '@/design/system';
import { teacherQueries } from '@/lib/teacher';
import { cn } from '@/lib/utils';

/**
 * A class workspace: the class's sections as tabs (the same tabs and motion as a student's
 * course) and the section in the outlet. Students get a course to read; teachers get a place to run it.
 */
export const Route = createFileRoute('/_app/classes/$courseId')({
  component: ClassLayout,
});

type To =
  | '/classes/$courseId'
  | '/classes/$courseId/content'
  | '/classes/$courseId/students'
  | '/classes/$courseId/register'
  | '/classes/$courseId/assignments'
  | '/classes/$courseId/lab'
  | '/classes/$courseId/quizzes'
  | '/classes/$courseId/exams'
  | '/classes/$courseId/marks'
  | '/classes/$courseId/announcements'
  | '/classes/$courseId/papers'
  | '/classes/$courseId/settings';

const SECTIONS: { to: To; label: string; icon: LucideIcon; exact?: boolean }[] = [
  { to: '/classes/$courseId', label: 'Overview', icon: LayoutGrid, exact: true },
  { to: '/classes/$courseId/content', label: 'Modules', icon: Rows3 },
  { to: '/classes/$courseId/students', label: 'Students', icon: UsersRound },
  { to: '/classes/$courseId/register', label: 'Register', icon: ListChecks },
  { to: '/classes/$courseId/assignments', label: 'Assignments', icon: FileText },
  { to: '/classes/$courseId/lab', label: 'Lab', icon: FlaskConical },
  { to: '/classes/$courseId/quizzes', label: 'Quizzes', icon: ListTodo },
  { to: '/classes/$courseId/exams', label: 'Exams', icon: Timer },
  { to: '/classes/$courseId/marks', label: 'Marks', icon: Calculator },
  { to: '/classes/$courseId/announcements', label: 'Announcements', icon: Megaphone },
  { to: '/classes/$courseId/papers', label: 'Question papers', icon: FileQuestion },
  { to: '/classes/$courseId/settings', label: 'Settings', icon: Settings2 },
];

function ClassLayout() {
  const { courseId } = Route.useParams();
  const q = useQuery(teacherQueries.class(courseId));
  const listed = useQueryClient()
    .getQueryData(teacherQueries.classes().queryKey)
    ?.find((c) => c.id === courseId);
  const course = q.data?.course ?? listed;
  return (
    <>
      <PageHeader
        eyebrow={
          <Link to="/classes">
            <BackLink>
              <ArrowLeft className="size-4" aria-hidden /> Courses
            </BackLink>
          </Link>
        }
        title={course?.title ?? 'Course'}
        subtitle={
          q.data
            ? `${q.data.course.code} · ${q.data.course.semester} · ${q.data.course.department} · ${ASSESSMENT_SCHEMES[q.data.course.kind].label} · ${q.data.students} students`
            : undefined
        }
      />
      <QueryView
        query={q}
        skeleton={
          <div className={layout.stack}>
            <Skeleton className="h-11 w-full max-w-3xl rounded-full" />
            <Skeleton className="h-[520px] rounded-card" />
          </div>
        }
      >
        {(c) => {
          const tabs = SECTIONS.filter(
            (t) => c.role === 'TEACHER' || t.to !== '/classes/$courseId/settings',
          ).map((t) => ({
            ...t,
            alert: t.to === '/classes/$courseId/students' ? c.stats.atRisk : undefined,
          }));
          const flags = (
            <>
              {c.course.status === 'DRAFT' && <Badge tone="warning">Draft</Badge>}
              {c.course.status === 'ARCHIVED' && <Badge tone="neutral">Archived</Badge>}
              {c.role === 'ASSISTANT' && <Badge tone="neutral">Assistant</Badge>}
            </>
          );
          return (
            <div className={layout.stack}>
              <div className={cn('stagger', layout.stack)}>
                {(c.course.status !== 'PUBLISHED' || c.role === 'ASSISTANT') && (
                  <div className="flex flex-wrap gap-1.5">{flags}</div>
                )}
                <SectionTabs tabs={tabs} label="Course sections" params={{ courseId }} />
              </div>
              <SectionPanel className={text.body}>
                <Outlet />
              </SectionPanel>
            </div>
          );
        }}
      </QueryView>
    </>
  );
}
