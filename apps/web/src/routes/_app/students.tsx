import type { TeacherStudentRow } from '@ailab/contracts';
import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { Search, UsersRound } from 'lucide-react';
import { useMemo, useState } from 'react';
import { CourseTag } from '@/components/learning/course-tag';
import { PageHeader } from '@/components/shell/page-header';
import { Meter, RiskBadges, useThreshold } from '@/components/teaching/parts';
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

export const Route = createFileRoute('/_app/students')({
  component: StudentsPage,
});

type Filter = 'risk' | 'all';

/** Everyone you teach, across classes; those who need a word first. */
function StudentsPage() {
  const q = useQuery(teacherQueries.students());
  const threshold = useThreshold();
  const [filter, setFilter] = useState<Filter>('risk');
  const [query, setQuery] = useState('');
  return (
    <>
      <PageHeader
        title="Students"
        subtitle="Everyone in your courses, with who needs attention first"
      />
      <QueryView query={q} skeleton={<Skeleton className="h-96 rounded-card" />}>
        {(rows) => {
          const risky = rows.filter((r) => r.risk.length).length;
          return (
            <div className={layout.stack}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Segmented
                  label="Show"
                  value={filter}
                  onChange={setFilter}
                  options={[
                    { value: 'risk', label: `Needs attention · ${risky}` },
                    { value: 'all', label: `Everyone · ${rows.length}` },
                  ]}
                />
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
              <Table rows={rows} threshold={threshold} query={query} risk={filter === 'risk'} />
            </div>
          );
        }}
      </QueryView>
    </>
  );
}

function Table({
  rows,
  threshold,
  query,
  risk,
}: {
  rows: TeacherStudentRow[];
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
        title={risk ? 'No one needs attention' : 'No one matches'}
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
              <th className={table.th}>Overall attendance</th>
              <th className={table.th}>By class</th>
              <th className={cn(table.th, 'text-right')}>Missed work</th>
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
                    pct={r.attendancePct}
                    threshold={threshold}
                    label={`${r.student.fullName} attendance`}
                  />
                </td>
                <td className={table.td}>
                  <span className="flex flex-wrap gap-1.5">
                    {r.classes.map((c) => (
                      <Link
                        key={c.course.id}
                        to="/classes/$courseId/students"
                        params={{ courseId: c.course.id }}
                        className="inline-flex items-center gap-1.5 rounded-full bg-shell py-0.5 pl-0.5 pr-2.5 text-sm hover:bg-surface-hover"
                        title={`${c.course.code}: ${c.pct == null ? 'no attendance yet' : `${c.pct}%`}`}
                      >
                        <CourseTag course={c.course} />
                        <span
                          className={cn(
                            'tabular',
                            c.pct != null && c.pct < threshold && 'font-semibold text-danger',
                          )}
                        >
                          {c.pct == null ? '—' : `${c.pct}%`}
                        </span>
                      </Link>
                    ))}
                  </span>
                </td>
                <td
                  className={cn(
                    table.td,
                    'text-right',
                    r.missed > 0 && 'font-semibold text-warning',
                  )}
                >
                  {r.missed}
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
