import {
  BarChart3,
  Bell,
  BookOpen,
  Bot,
  Building2,
  CalendarCheck,
  CalendarDays,
  ClipboardCheck,
  FileText,
  FlaskConical,
  GraduationCap,
  House,
  Inbox,
  KeyRound,
  Landmark,
  LayoutDashboard,
  Library,
  MessageCircleMore,
  ListChecks,
  ListTodo,
  Network,
  ScrollText,
  Server,
  Upload,
  UsersRound,
  Palette,
  ScanSearch,
  Settings,
  ShieldCheck,
  Table2,
  type LucideIcon,
} from 'lucide-react';
import type { MeResponse } from '@ailab/contracts';
import { useMemo } from 'react';
import { useAuth } from '@/lib/auth-context';

type Role = MeResponse['roles'][number]['role'];

/** Everyone signed in. Admins run the college from the admin console (docs/admin.md). */
const ALL: Role[] = ['STUDENT', 'TEACHER', 'INSTITUTION_ADMIN', 'DEPARTMENT_ADMIN'];
const ADMIN: Role[] = ['INSTITUTION_ADMIN', 'DEPARTMENT_ADMIN'];
const IA: Role[] = ['INSTITUTION_ADMIN'];
const STUDENT: Role[] = ['STUDENT'];
const TEACHER: Role[] = ['TEACHER'];
const LEARNING: Role[] = ['STUDENT', 'TEACHER'];

export type NavGroup = 'admin' | 'learn' | 'workspace' | 'assess' | 'people' | 'plan' | 'insights';

/**
 * Sidebar headings, in order. Students learn and plan; teachers run a workspace, assess and
 * look after people. A group shows only when it has sections for the person signed in.
 */
export const NAV_GROUPS: { id: NavGroup; label: string }[] = [
  { id: 'admin', label: 'Administration' },
  { id: 'learn', label: 'Learn' },
  { id: 'workspace', label: 'Workspace' },
  { id: 'assess', label: 'Assess' },
  { id: 'people', label: 'People' },
  { id: 'plan', label: 'Plan' },
  { id: 'insights', label: 'Insights' },
];

export interface Section {
  to: string;
  label: string;
  icon: LucideIcon;
  /** Who sees it. A person with several roles sees the union. */
  roles: Role[];
  /** Roadmap phase that builds it (docs/roadmap.md). */
  phase: 1 | 2 | 3 | 4 | 5;
  /**
   * Shown only once the module actually works: nothing is faked (roadmap rule 6).
   * `true` for every role in `roles`, or the roles it already works for.
   */
  live: boolean | Role[];
  /** `main` sits in the rail; `meta` after the gap; `hidden` is reachable but not in the rail. */
  place: 'main' | 'meta' | 'hidden';
  /** Heading it sits under in the expanded sidebar (`main` sections only). */
  group: NavGroup;
  /** Live count shown beside it in the sidebar. */
  badge?: 'assignments' | 'notifications' | 'review';
  /** Short description for the command palette. */
  hint: string;
  /** Match only this exact path (the home page). */
  exact?: boolean;
  /** Opens something instead of navigating (the AI tutor sidebar). */
  action?: 'tutor';
  /** Hidden when the institution switched the feature off (admin → Access and roles). */
  enabled?: (access: MeResponse['access']) => boolean;
}

/**
 * The site map: the single source for the rail, the bottom bar and the command palette.
 * Structure follows docs/design/reference/structure-map.md. To ship a section, build its
 * route and set `live: true`; it then appears for the right roles everywhere at once.
 * Full-screen modes (lab workspace, exam) are entered from their pages, not from here.
 */
export const SITE_MAP: Section[] = [
  {
    to: '/admin',
    label: 'Admin console',
    icon: Building2,
    roles: ADMIN,
    phase: 5,
    live: true,
    place: 'main',
    group: 'admin',
    hint: 'Run the institution: people, departments, courses, settings',
  },
  {
    to: '/',
    label: 'Today',
    icon: House,
    roles: STUDENT,
    phase: 1,
    live: true,
    place: 'main',
    group: 'learn',
    hint: 'Page',
    exact: true,
  },
  {
    to: '/',
    label: 'Overview',
    icon: LayoutDashboard,
    roles: TEACHER,
    phase: 3,
    live: true,
    place: 'main',
    group: 'workspace',
    hint: 'Your courses at a glance',
    exact: true,
  },
  {
    to: '/classes',
    label: 'Courses',
    icon: Library,
    roles: TEACHER,
    phase: 3,
    live: true,
    place: 'main',
    group: 'workspace',
    hint: 'Modules, students, attendance and marks per course',
  },
  {
    to: '/schedule',
    label: 'Schedule',
    icon: CalendarDays,
    roles: TEACHER,
    phase: 3,
    live: true,
    place: 'main',
    group: 'workspace',
    hint: 'Your sessions and deadlines by week',
  },
  {
    to: '/courses',
    label: 'Courses',
    icon: BookOpen,
    roles: STUDENT,
    phase: 2,
    live: true,
    place: 'main',
    group: 'learn',
    hint: 'Modules, experiments and resources',
  },
  {
    to: '/assignments',
    label: 'Assignments',
    icon: FileText,
    roles: STUDENT,
    phase: 3,
    live: true,
    place: 'main',
    group: 'learn',
    badge: 'assignments',
    hint: 'Work to do and submissions',
  },
  {
    to: '/submissions',
    label: 'Submissions',
    icon: Inbox,
    roles: STUDENT,
    phase: 3,
    live: true,
    place: 'main',
    group: 'learn',
    hint: 'Everything you have handed in, with marks and feedback',
  },
  {
    to: '/lab',
    label: 'Lab',
    icon: FlaskConical,
    roles: STUDENT,
    phase: 3,
    live: true,
    place: 'main',
    group: 'learn',
    hint: 'Experiments, code and reviews',
  },
  {
    to: '/quizzes',
    label: 'Quizzes',
    icon: ListTodo,
    roles: STUDENT,
    phase: 5,
    live: true,
    place: 'main',
    group: 'learn',
    hint: 'Course quizzes and results',
  },
  {
    to: '/review',
    label: 'Review',
    icon: ClipboardCheck,
    roles: TEACHER,
    phase: 3,
    live: true,
    place: 'main',
    group: 'assess',
    badge: 'review',
    hint: 'Lab code and assignments to grade',
  },
  {
    to: '/assignments',
    label: 'Assignments',
    icon: FileText,
    roles: TEACHER,
    phase: 3,
    live: true,
    place: 'main',
    group: 'assess',
    hint: 'Set work and follow who has submitted',
  },
  {
    to: '#tutor',
    label: 'AI tutor',
    icon: Bot,
    roles: STUDENT,
    phase: 4,
    live: true,
    place: 'main',
    group: 'learn',
    hint: 'Ask anything, viva practice and quizzes (⌘J)',
    action: 'tutor',
    enabled: (a) => a.student.aiTutor,
  },
  {
    to: '/attendance',
    label: 'Attendance',
    icon: CalendarCheck,
    roles: STUDENT,
    phase: 2,
    live: STUDENT,
    place: 'main',
    group: 'plan',
    hint: 'Sessions and percentages',
  },
  {
    to: '/calendar',
    label: 'Calendar',
    icon: CalendarDays,
    roles: STUDENT,
    phase: 3,
    live: STUDENT,
    place: 'main',
    group: 'plan',
    hint: 'Labs, deadlines and exams',
  },
  {
    to: '/integrity',
    label: 'Integrity',
    icon: ScanSearch,
    roles: TEACHER,
    phase: 4,
    live: true,
    place: 'main',
    group: 'assess',
    hint: 'Find students who handed in the same code',
    enabled: (a) => a.teacher.runIntegrity,
  },
  {
    to: '/exams',
    label: 'Exams',
    icon: GraduationCap,
    roles: LEARNING,
    phase: 5,
    live: false,
    place: 'main',
    group: 'plan',
    hint: 'Quizzes and proctored exams',
  },
  {
    to: '/gradebook',
    label: 'Gradebook',
    icon: Table2,
    roles: TEACHER,
    phase: 5,
    live: true,
    place: 'main',
    group: 'assess',
    hint: 'Internal marks and release, per course',
  },
  {
    to: '/register',
    label: 'Register',
    icon: ListChecks,
    roles: TEACHER,
    phase: 2,
    live: true,
    place: 'main',
    group: 'people',
    hint: 'Take attendance for your sessions',
  },
  {
    to: '/students',
    label: 'Students',
    icon: UsersRound,
    roles: TEACHER,
    phase: 3,
    live: true,
    place: 'main',
    group: 'people',
    hint: 'Everyone you teach, who needs attention first',
  },
  {
    to: '/reports',
    label: 'Performance',
    icon: BarChart3,
    roles: LEARNING,
    phase: 5,
    live: STUDENT,
    place: 'main',
    group: 'insights',
    hint: 'Performance and analytics',
  },

  {
    to: '/messages',
    label: 'Messages',
    icon: MessageCircleMore,
    roles: LEARNING,
    phase: 3,
    live: true,
    place: 'hidden',
    group: 'learn',
    hint: 'Class channels, groups and private chats',
  },
  {
    to: '/notifications',
    label: 'Notifications',
    icon: Bell,
    roles: ALL,
    phase: 3,
    live: true,
    place: 'hidden',
    group: 'learn',
    badge: 'notifications',
    hint: 'Everything that happened',
  },
  {
    to: '/settings',
    label: 'Settings',
    icon: Settings,
    roles: ALL,
    phase: 1,
    live: true,
    place: 'meta',
    group: 'learn',
    hint: 'Appearance',
  },
  {
    to: '/settings/security',
    label: 'Security and devices',
    icon: ShieldCheck,
    roles: ALL,
    phase: 1,
    live: true,
    place: 'hidden',
    group: 'learn',
    hint: 'Settings',
  },
];

/** Admin console sections: in the palette, not the rail (the console has its own index). */
const ADMIN_PAGES: { to: string; label: string; hint: string; icon: LucideIcon; roles: Role[] }[] =
  [
    {
      to: '/admin/people',
      label: 'People',
      hint: 'Admin · students, teachers, admins',
      icon: UsersRound,
      roles: ADMIN,
    },
    {
      to: '/admin/people/import',
      label: 'Import people',
      hint: 'Admin · CSV of students or teachers',
      icon: Upload,
      roles: ADMIN,
    },
    {
      to: '/admin/departments',
      label: 'Departments',
      hint: 'Admin · HOD / Coordinators and statistics',
      icon: Building2,
      roles: ADMIN,
    },
    {
      to: '/admin/structure',
      label: 'Academic structure',
      hint: 'Admin · years, semesters, programs, classes',
      icon: Network,
      roles: ADMIN,
    },
    {
      to: '/admin/teaching',
      label: 'Courses and teaching',
      hint: 'Admin · staff, enrolment, workload',
      icon: Library,
      roles: ADMIN,
    },
    {
      to: '/admin/access',
      label: 'Access and roles',
      hint: 'Admin · what people can use, passwords',
      icon: KeyRound,
      roles: ADMIN,
    },
    {
      to: '/admin/audit',
      label: 'Audit log',
      hint: 'Admin · every change, who and when',
      icon: ScrollText,
      roles: ADMIN,
    },
    {
      to: '/admin/institution',
      label: 'Institution',
      hint: 'Admin · details, policies, defaults',
      icon: Landmark,
      roles: ADMIN,
    },
    {
      to: '/admin/system',
      label: 'System',
      hint: 'Admin · health, backups, maintenance',
      icon: Server,
      roles: IA,
    },
  ];

/** Extra palette entries that are not rail sections. */
const PALETTE_EXTRAS = [{ to: '/settings', label: 'Appearance', hint: 'Settings', icon: Palette }];

/** The sections this person can use right now, already split for the rail. */
export function useNavigation() {
  const { hasRole, state } = useAuth();
  const access = state.status === 'authenticated' ? state.me.access : null;
  const key =
    SITE_MAP.map((s) =>
      (s.live === true ? s.roles : s.live || []).some(hasRole) &&
      (!s.enabled || !access || s.enabled(access))
        ? 1
        : 0,
    ).join('') + ADMIN_PAGES.map((p) => (p.roles.some(hasRole) ? 1 : 0)).join('');
  return useMemo(() => {
    const mine = SITE_MAP.filter((_, i) => key[i] === '1');
    const admin = ADMIN_PAGES.filter((_, i) => key[SITE_MAP.length + i] === '1');
    return {
      main: mine.filter((s) => s.place === 'main'),
      meta: mine.filter((s) => s.place === 'meta'),
      pages: [...mine.filter((s) => s.to !== '/settings'), ...admin, ...PALETTE_EXTRAS],
    };
  }, [key]);
}
