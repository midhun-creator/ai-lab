import {
  ASSESSMENT_SCHEMES,
  computeMarks,
  type CourseMarks,
  editableComponents,
  formatMark,
} from '@ailab/contracts';
import { useQuery } from '@tanstack/react-query';
import { useBlocker } from '@tanstack/react-router';
import { Save, Search, Users } from 'lucide-react';
import { useMemo, useState } from 'react';
import { toast } from '@/components/ui/toast';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { QueryView } from '@/components/ui/query-view';
import { Skeleton } from '@/components/ui/skeleton';
import { layout, surface, text } from '@/design/system';
import { ApiError } from '@/lib/api';
import { formatDateTime } from '@/lib/dates';
import { teacherQueries, useSaveMarks } from '@/lib/teacher';
import { cn } from '@/lib/utils';
import {
  draftIsValid,
  type MarkDrafts,
  MarksTable,
  schemeFormula,
  withDrafts,
} from './marks-table';

/** The course's marks for its teachers: the class table, editable, with live totals. */
export function TeacherMarks({ courseId }: { courseId: string }) {
  const q = useQuery(teacherQueries.courseMarks(courseId));
  return (
    <QueryView query={q} skeleton={<Skeleton className="h-[480px] rounded-card" />}>
      {(d) => <MarksEditor data={d} />}
    </QueryView>
  );
}

function MarksEditor({ data }: { data: CourseMarks }) {
  const scheme = ASSESSMENT_SCHEMES[data.kind];
  const save = useSaveMarks(data.course.id);
  const [drafts, setDrafts] = useState<MarkDrafts>({});
  const [query, setQuery] = useState('');

  const components = useMemo(
    () => new Map(editableComponents(scheme).map((c) => [c.key, c])),
    [scheme],
  );
  // Only drafts that differ from what is saved count as changes.
  const changes = Object.entries(drafts).filter(([k, v]) => {
    const [studentId, component] = k.split(':') as [string, string];
    const saved = data.rows.find((r) => r.studentId === studentId)?.entries[component];
    const next = v.trim() === '' ? undefined : Number(v);
    return next !== saved;
  });
  const invalid = changes.filter(([k, v]) => !draftIsValid(v, components.get(k.split(':')[1]!)!));
  const dirty = changes.length > 0;

  useBlocker({
    shouldBlockFn: () => dirty && !window.confirm('Leave without saving your marks?'),
    enableBeforeUnload: () => dirty,
  });

  const shown = data.rows.filter((r) => {
    const t = query.trim().toLowerCase();
    return !t || r.fullName.toLowerCase().includes(t) || r.registrationNo.toLowerCase().includes(t);
  });
  const totals = data.rows.map((r) =>
    computeMarks(scheme, withDrafts(scheme, r, drafts), r.attendance),
  );
  const complete = totals.filter((m) => m.complete).length;

  const submit = async () => {
    try {
      await save.mutateAsync({
        marks: changes.map(([k, v]) => {
          const [studentId, component] = k.split(':') as [string, string];
          return { studentId, component, value: v.trim() === '' ? null : Number(v) };
        }),
      });
      setDrafts({});
      toast.success('Marks saved', {
        description: `${changes.length} ${changes.length === 1 ? 'mark' : 'marks'} updated. Students see them now.`,
      });
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Couldn't save the marks. Try again.");
    }
  };

  if (!data.rows.length) {
    return (
      <Card className="p-3">
        <EmptyState icon={Users} description="No students are enrolled in this course yet." />
      </Card>
    );
  }

  return (
    <div className={layout.stack}>
      <Card className="p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-3">
              <h2 className={text.heading}>Internal marks</h2>
              <Badge tone="outline">
                {scheme.label} · out of {scheme.total}
              </Badge>
            </div>
            <p className={cn(text.caption, 'mt-1')}>
              {complete} of {data.rows.length} students fully marked
              {data.updatedAt && ` · last saved ${formatDateTime(data.updatedAt)}`}
            </p>
          </div>
          <div className="relative w-full lg:w-72">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-ink-muted"
              aria-hidden
            />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Find a student"
              aria-label="Find a student by name or register number"
              className="pl-10"
            />
          </div>
        </div>

        <div className="mt-5">
          {shown.length ? (
            <MarksTable
              scheme={scheme}
              rows={shown}
              drafts={drafts}
              onDraft={(k, v) => setDrafts((d) => ({ ...d, [k]: v }))}
            />
          ) : (
            <EmptyState icon={Search} description={`No student matches “${query}”.`} />
          )}
        </div>

        <p className={cn(text.meta, 'mt-4 leading-6')}>
          {schemeFormula(scheme)}. Averages and totals are worked out for you, and the total is
          rounded up to a whole mark. Attendance comes from the register unless you type a mark;
          clear it to go back. Marks go in whole or half steps. Press Enter to move down a column.
        </p>
      </Card>

      {dirty && (
        <div className="animate-swap sticky bottom-4 z-20 w-full">
          <div
            className={cn(
              surface.floatBar,
              'flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between',
            )}
          >
            <p className={text.bodyStrong} role="status">
              {invalid.length
                ? `${invalid.length} ${invalid.length === 1 ? 'mark is' : 'marks are'} out of range`
                : `${changes.length} unsaved ${changes.length === 1 ? 'change' : 'changes'}`}
              {invalid.length > 0 && (
                <span className={cn(text.caption, 'ml-2 font-normal')}>
                  {invalid.slice(0, 1).map(([k]) => {
                    const c = components.get(k.split(':')[1]!)!;
                    return `${c.label} is out of ${formatMark(c.max)}.`;
                  })}
                </span>
              )}
            </p>
            <div className="flex gap-3">
              <Button variant="outline" onClick={() => setDrafts({})} disabled={save.isPending}>
                Discard
              </Button>
              <Button
                onClick={() => void submit()}
                loading={save.isPending}
                disabled={invalid.length > 0}
              >
                <Save aria-hidden /> Save marks
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
