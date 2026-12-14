import type { CourseDetail } from '@ailab/contracts';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, Link, Navigate, Outlet, useLocation } from '@tanstack/react-router';
import { ArrowLeft, CalendarClock, UserRound } from 'lucide-react';
import { CourseBand } from '@/components/learning/course-band';
import { CourseSectionNav } from '@/components/learning/course-sections';
import { SectionPanel } from '@/components/ui/section-tabs';
import { PageHeader } from '@/components/shell/page-header';
import { ProgressRing } from '@/components/ui/progress-ring';
import { BackLink, QueryView } from '@/components/ui/query-view';
import { Skeleton } from '@/components/ui/skeleton';
import { layout, text, tintText } from '@/design/system';
import { formatDateTime } from '@/lib/dates';
import { useAuth } from '@/lib/auth-context';
import { studentQueries } from '@/lib/student';
import { cn } from '@/lib/utils';

/**
 * Shell shared by every section of a course (Overview, Experiments, Notes, Question papers):
 * the header, the course banner and the section tabs. Sections render in the outlet below, so
 * switching between them keeps the banner still and only the section builds in.
 * Detail pages (an experiment, a reading, a paper) sit outside this layout, full width.
 */
export const Route = createFileRoute('/_app/courses/$courseId/_course')({
  component: CourseLayout,
});

function CourseLayout() {
  const { hasRole } = useAuth();
  return hasRole('TEACHER') && !hasRole('STUDENT') ? <TeacherRedirect /> : <StudentCourseLayout />;
}

/**
 * Teachers run their courses from the class workspace; old links to a course land there,
 * on Marks if that is where they pointed.
 */
function TeacherRedirect() {
  const { courseId } = Route.useParams();
  const marks = useLocation({ select: (l) => l.pathname.endsWith('/marks') });
  return marks ? (
    <Navigate to="/classes/$courseId/marks" params={{ courseId }} replace />
  ) : (
    <Navigate to="/classes/$courseId" params={{ courseId }} replace />
  );
}

function StudentCourseLayout() {
  const { courseId } = Route.useParams();
  const q = useQuery(studentQueries.course(courseId));
  // Arriving from the course list, its card already knows the colour: the banner's band is
  // there at once (and the card's band morphs into it) while the details load.
  const queryClient = useQueryClient();
  const summary = queryClient
    .getQueryData(studentQueries.courses().queryKey)
    ?.find((c) => c.id === courseId);
  return (
    <>
      <PageHeader
        eyebrow={
          <Link to="/courses">
            <BackLink>
              <ArrowLeft className="size-4" aria-hidden /> Courses
            </BackLink>
          </Link>
        }
        title={q.data?.title ?? summary?.title ?? 'Course'}
        subtitle={q.data ? `${q.data.code} · ${q.data.semester} · ${q.data.department}` : undefined}
      />
      <QueryView
        query={q}
        skeleton={
          <div className={layout.stack}>
            {summary ? (
              <div className="relative min-h-[11.5rem] rounded-card">
                <CourseBand courseId={courseId} tint={summary.tint} variant="banner" />
              </div>
            ) : (
              <Skeleton className="h-40 rounded-card" />
            )}
            <Skeleton className="h-11 w-96 max-w-full rounded-full" />
            <Skeleton className="h-96 rounded-card" />
          </div>
        }
      >
        {(c) => (
          <div className={layout.stack}>
            <div className={cn('stagger', layout.stack)}>
              <CourseBanner c={c} />
              <CourseSectionNav c={c} />
            </div>
            <SectionPanel>
              <Outlet />
            </SectionPanel>
          </div>
        )}
      </QueryView>
    </>
  );
}

function CourseBanner({ c }: { c: CourseDetail }) {
  return (
    <div className={cn('relative min-h-[11.5rem] rounded-card p-7', tintText[c.tint])}>
      <CourseBand courseId={c.id} tint={c.tint} variant="banner" />
      <div className="course-banner-body relative flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
        <div className="max-w-2xl">
          <p className={cn(text.overline, 'text-current opacity-80')}>{c.code}</p>
          <p className="mt-2 text-xl text-ink">{c.description}</p>
          <p className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-md text-ink">
            <span className="inline-flex items-center gap-1.5">
              <UserRound className="size-4" aria-hidden />{' '}
              {c.teachers.map((t) => t.fullName).join(', ')}
            </span>
            {c.nextSession && (
              <span className="inline-flex items-center gap-1.5">
                <CalendarClock className="size-4" aria-hidden /> Next class{' '}
                {formatDateTime(c.nextSession.startsAt)} · {c.nextSession.room}
              </span>
            )}
          </p>
        </div>
        <div className="flex items-center gap-6 rounded-tile bg-surface/70 p-4">
          <ProgressRing value={c.progress} size={84} stroke={8} label={`Progress ${c.progress}%`}>
            <span className="text-xl font-semibold tabular">{c.progress}%</span>
          </ProgressRing>
          <dl className="grid gap-1 text-md">
            <div className="flex gap-2">
              <dt className="text-ink-muted">Modules</dt>
              <dd className="font-semibold tabular">{c.moduleCount}</dd>
            </div>
            <div className="flex gap-2">
              <dt className="text-ink-muted">Activities</dt>
              <dd className="font-semibold tabular">{c.activityCount}</dd>
            </div>
            <div className="flex gap-2">
              <dt className="text-ink-muted">Attendance</dt>
              <dd className="font-semibold tabular">
                {c.attendancePct == null ? '—' : `${c.attendancePct}%`}
              </dd>
            </div>
          </dl>
        </div>
      </div>
    </div>
  );
}
