import type { ActivityItem, CourseDetail } from '@ailab/contracts';
import { useQuery } from '@tanstack/react-query';
import { getRouteApi, useRouterState } from '@tanstack/react-router';
import {
  ClipboardCheck,
  FileQuestion,
  FlaskConical,
  LayoutGrid,
  ListTodo,
  NotebookText,
  Timer,
  type LucideIcon,
} from 'lucide-react';
import { SectionTabs } from '@/components/ui/section-tabs';
import { studentQueries } from '@/lib/student';

/**
 * The sections inside every course, in tab order. This list is the single source of truth:
 * the tabs, their counts and their order all come from here, so every course has the same
 * structure. To add a section, add a route under `routes/_app/courses/$courseId/_course/`
 * and one entry here.
 */
export const COURSE_SECTIONS = [
  { id: 'overview', label: 'Overview', to: '/courses/$courseId', icon: LayoutGrid },
  {
    id: 'notes',
    label: 'Notes',
    to: '/courses/$courseId/notes',
    icon: NotebookText,
    count: (c) => activitiesOf(c, 'RESOURCE').length,
  },
  {
    id: 'experiments',
    label: 'Experiments',
    to: '/courses/$courseId/experiments',
    icon: FlaskConical,
    count: (c) => activitiesOf(c, 'EXPERIMENT').length,
  },
  {
    id: 'papers',
    label: 'Question papers',
    to: '/courses/$courseId/papers',
    icon: FileQuestion,
    count: (c) => c.paperCount,
  },
  { id: 'quizzes', label: 'Quizzes', to: '/courses/$courseId/quizzes', icon: ListTodo },
  { id: 'exams', label: 'Exams', to: '/courses/$courseId/exams', icon: Timer },
  { id: 'marks', label: 'Marks', to: '/courses/$courseId/marks', icon: ClipboardCheck },
] as const satisfies readonly CourseSection[];

export interface CourseSection {
  id: string;
  label: string;
  /** The section's route; every section lives under /courses/$courseId. */
  to:
    | '/courses/$courseId'
    | '/courses/$courseId/experiments'
    | '/courses/$courseId/notes'
    | '/courses/$courseId/papers'
    | '/courses/$courseId/quizzes'
    | '/courses/$courseId/exams'
    | '/courses/$courseId/marks';
  icon: LucideIcon;
  /** Shown beside the label, from the course the layout has already loaded. */
  count?: (c: CourseDetail) => number;
}

/** Every activity of one kind across the course's modules, with its module, in path order. */
export function activitiesOf(c: CourseDetail, kind: ActivityItem['kind']) {
  return c.modules.flatMap((m) =>
    m.activities.filter((a) => a.kind === kind).map((a) => ({ ...a, module: m })),
  );
}

const layoutRoute = getRouteApi('/_app/courses/$courseId/_course');

/**
 * The course a section belongs to. The course layout renders sections only once the course
 * has loaded, so inside a section this is always available (and shared from the cache).
 */
export function useCourse(): CourseDetail {
  const { courseId } = layoutRoute.useParams();
  return useQuery(studentQueries.course(courseId)).data!;
}

/** Tabs between a course's sections: the shared section tabs (components/ui/section-tabs). */
export function CourseSectionNav({ c }: { c: CourseDetail }) {
  const path = useRouterState({ select: (s) => s.location.pathname });
  const onModule = path.startsWith(`/courses/${c.id}/modules/`);
  const tabs = COURSE_SECTIONS.map((s) => ({
    to: s.to,
    label: s.label,
    icon: s.icon,
    // A module page belongs to Overview, where the modules are listed.
    exact: s.id === 'overview' ? !onModule : false,
    count: 'count' in s ? s.count(c) : null,
  }));
  return <SectionTabs tabs={tabs} label="Course sections" params={{ courseId: c.id }} />;
}
