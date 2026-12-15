import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link, redirect } from '@tanstack/react-router';
import { CalendarClock, Clock3, GraduationCap, Laptop, ShieldCheck, Sparkles } from 'lucide-react';
import { StudentToday } from '@/components/learning/student-today';
import { TeacherOverview } from '@/components/teaching/teacher-overview';
import { PageHeader } from '@/components/shell/page-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { DetailList } from '@/components/ui/detail-list';
import { EmptyState } from '@/components/ui/empty-state';
import { IconTile } from '@/components/ui/icon-tile';
import { Skeleton } from '@/components/ui/skeleton';
import { StatCard } from '@/components/ui/stat-card';
import { layout, text } from '@/design/system';
import { useAuth, useMe } from '@/lib/auth-context';
import { sessionsQuery } from '@/lib/queries';
import { primaryRoleLabel } from '@/lib/roles';
import { cn, formatRelative } from '@/lib/utils';

export const Route = createFileRoute('/_app/')({
  // Admins who neither study nor teach start in the admin console.
  beforeLoad: ({ context }) => {
    const me = context.auth?.state.status === 'authenticated' ? context.auth.state.me : null;
    const roles = new Set(me?.roles.map((r) => r.role));
    if (
      !roles.has('STUDENT') &&
      !roles.has('TEACHER') &&
      (roles.has('INSTITUTION_ADMIN') || roles.has('DEPARTMENT_ADMIN'))
    )
      throw redirect({ to: '/admin' });
  },
  component: TodayRoute,
});

/** Students get their learning dashboard, teachers their overview; anyone else the account page. */
function TodayRoute() {
  const { hasRole } = useAuth();
  if (hasRole('STUDENT')) return <StudentToday />;
  if (hasRole('TEACHER')) return <TeacherOverview />;
  return <TodayPage />;
}

function greeting(timezone: string) {
  const hour = Number(
    new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hour12: false, timeZone: timezone }).format(
      new Date(),
    ),
  );
  return hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
}

function TodayPage() {
  const me = useMe();
  const { hasRole } = useAuth();
  const sessions = useQuery(sessionsQuery);
  const firstName = me.user.fullName.split(' ')[0];
  const today = new Intl.DateTimeFormat(undefined, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: me.institution.timezone,
  }).format(new Date());
  const isStudent = hasRole('STUDENT');
  const extraRoles = me.roles.length - 1;
  const roleLabel = primaryRoleLabel(me.roles);

  return (
    <>
      <PageHeader
        title={`Hello, ${firstName}!`}
        subtitle={`${greeting(me.institution.timezone)}. It's ${today}.`}
      />

      <div className={cn('stagger grid grid-cols-1 md:grid-cols-3', layout.gap)}>
        <StatCard
          icon={GraduationCap}
          tone="sage"
          label="Your role"
          value={roleLabel}
          caption={extraRoles > 0 ? `+${extraRoles} more` : me.institution.code}
        />
        <StatCard
          icon={Laptop}
          tone="lavender"
          label="Signed-in devices"
          value={sessions.data ? sessions.data.length : <Skeleton className="h-9 w-10" />}
          caption="including this one"
          to="/settings/security"
          linkLabel="Manage signed-in devices"
        />
        <StatCard
          icon={Clock3}
          tone="sand"
          label="Last sign-in"
          value={me.previousLoginAt ? formatRelative(me.previousLoginAt) : 'First time'}
          caption={me.previousLoginAt ? 'before this one' : 'welcome to AI LAB'}
        />

        <Card className="md:col-span-2">
          <CardHeader action={<Badge tone="neutral">Nothing due</Badge>}>
            <CardTitle>Coming up</CardTitle>
            <CardDescription>
              Deadlines, experiments and quizzes from all your courses
            </CardDescription>
          </CardHeader>
          <CardContent>
            <EmptyState
              icon={CalendarClock}
              title="You're all caught up"
              description={
                isStudent
                  ? 'Once you are enrolled in courses, your assignments and lab work will show up here.'
                  : 'Once you are assigned to courses, submissions waiting for review will show up here.'
              }
            />
          </CardContent>
        </Card>

        <Card tilt="right">
          <CardHeader>
            <CardTitle>Your account</CardTitle>
            <CardDescription>{me.institution.name}</CardDescription>
          </CardHeader>
          <CardContent>
            <DetailList
              items={[
                { label: 'Username', value: me.user.username },
                { label: 'Email', value: me.user.email },
                { label: 'Roles', value: `${roleLabel}${extraRoles > 0 ? ` +${extraRoles}` : ''}` },
              ]}
            />
            <Button asChild variant="outline" className="mt-3 w-full">
              <Link to="/settings">Settings</Link>
            </Button>
          </CardContent>
        </Card>

        <Card className="flex items-center gap-4 p-5 md:col-span-3">
          <IconTile icon={ShieldCheck} />
          <div className="min-w-0 flex-1">
            <p className={text.rowTitle}>Your sign-in is protected</p>
            <p className={text.caption}>
              See every device signed in to your account, and sign out any of them.
            </p>
          </div>
          <Button asChild variant="soft" className="hidden sm:inline-flex">
            <Link to="/settings/security">
              <Sparkles aria-hidden /> Review devices
            </Link>
          </Button>
        </Card>
      </div>
    </>
  );
}
