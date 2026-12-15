import type { RosterRow } from '@ailab/contracts';
import { useQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { Search, UsersRound } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Meter, RiskBadges } from '@/components/teaching/parts';
import { UserAvatar } from '@/components/ui/avatar';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { QueryView } from '@/components/ui/query-view';
import { Segmented } from '@/components/ui/segmented';
import { Skeleton } from '@/components/ui/skeleton';
import { layout, table, text } from '@/design/system';
import { teacherQueries } from '@/lib/teacher';
import { cn } from '@/lib/utils';

export const Route = createFileRoute('/_app/classes/$courseId/students')({
  component: ClassStudents,
});

type Filter = 'all' | 'risk';

/**
 * The class roll with each student's standing: attendance, work handed in, lab, flags.
 * Read-only: enrolment is done by the HOD or the Main Admin in the admin console.
 */
function ClassStudents() {
  const { courseId } = Route.useParams();
  const q = useQuery(teacherQueries.roster(courseId));
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  return (
    <QueryView query={q} skeleton={<Skeleton className="h-96 rounded-card" />}>
      {(r) => {
        const risky = r.rows.filter((x) => x.risk.length).length;
        return (
          <div className={layout.stack}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <Segmented
                label="Show"
                value={filter}
                onChange={setFilter}
                options={[
                  { value: 'all', label: `Everyone · ${r.rows.length}` },
                  { value: 'risk', label: `At risk · ${risky}` },
                ]}
              />
              <div className="flex w-full flex-wrap items-center gap-3 sm:w-auto">
                <label className="relative w-full sm:w-72">
                  <span className="sr-only">Search students</span>
                  <Search
                    className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-ink-faint"
                    aria-hidden
                  />
                  <Input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Name or registration no."
                    className="pl-10"
                  />
                </label>
              </div>
            </div>
            {r.rows.length ? (
              <Roster
                rows={r.rows}
                threshold={r.threshold}
                query={query}
                risk={filter === 'risk'}
              />
            ) : (
              <EmptyState
                icon={UsersRound}
                title="No students yet"
                description="Your HOD or the Main Admin enrols students in this course."
              />
            )}
          </div>
        );
      }}
    </QueryView>
  );
}

function Roster({
  rows,
  threshold,
  query,
  risk,
}: {
  rows: RosterRow[];
  threshold: number;
  query: string;
  risk: boolean;
}) {
  const shown = useMemo(() => {
    const t = query.trim().toLowerCase();
    return rows.filter(
      (r) =>
        (!risk || r.risk.length) &&
        (!t ||
          r.student.fullName.toLowerCase().includes(t) ||
          (r.student.registrationNo ?? '').toLowerCase().includes(t)),
    );
  }, [rows, query, risk]);
  if (!shown.length) {
    return (
      <EmptyState
        icon={UsersRound}
        title={risk ? 'Nobody at risk' : 'No one matches'}
        description={
          risk
            ? `Everyone is at or above ${threshold}% and handing work in.`
            : 'Try another name or number.'
        }
      />
    );
  }
  return (
    <Card className="p-3">
      <div className={cn(table.frame, 'border-0')}>
        <table className={table.table}>
          <thead>
            <tr>
              <th className={table.th}>Student</th>
              <th className={table.th}>Attendance</th>
              <th className={cn(table.th, 'text-right')}>Assignments</th>
              <th className={cn(table.th, 'text-right')}>Lab verified</th>
              <th className={table.th}>Standing</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <tr key={r.student.id} className={table.row}>
                <td className={table.td}>
                  <span className="flex items-center gap-3">
                    <UserAvatar name={r.student.fullName} className="size-9" />
                    <span>
                      <span className={cn(text.bodyStrong, 'block')}>{r.student.fullName}</span>
                      <span className={text.meta}>{r.student.registrationNo ?? '—'}</span>
                    </span>
                  </span>
                </td>
                <td className={table.td}>
                  <Meter
                    pct={r.attendance.pct}
                    threshold={threshold}
                    label={`${r.student.fullName} attendance`}
                  />
                  {r.attendance.total > 0 && (
                    <span className={cn(text.meta, 'block')}>
                      {r.attendance.attended} of {r.attendance.total} sessions
                    </span>
                  )}
                </td>
                <td className={cn(table.td, 'text-right')}>
                  <span
                    className={cn(
                      r.assignments.submitted < r.assignments.due && 'font-semibold text-warning',
                    )}
                  >
                    {r.assignments.submitted}/{r.assignments.total}
                  </span>
                </td>
                <td className={cn(table.td, 'text-right')}>
                  {r.lab.verified}/{r.lab.total}
                </td>
                <td className={table.td}>
                  <RiskBadges risk={r.risk} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
