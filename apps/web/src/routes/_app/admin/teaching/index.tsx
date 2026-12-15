import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { Landmark, Plus } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  ConsoleHeader,
  DataTable,
  Mono,
  Panel,
  Person,
  SearchBox,
  Select,
  StatusTag,
  Td,
  Th,
  Tr,
} from '@/components/admin/console';
import { FieldGrid, NumberField, SelectField, TextField, useDraft } from '@/components/admin/forms';
import { CourseTag } from '@/components/learning/course-tag';
import { Button } from '@/components/ui/button';
import { Dialog, DialogActions, DialogContent } from '@/components/ui/dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { QueryView } from '@/components/ui/query-view';
import { Segmented } from '@/components/ui/segmented';
import { Skeleton } from '@/components/ui/skeleton';
import { adminApi, adminQueries, useAdminAction, useAdminRole } from '@/lib/admin';
import { cn, formatRelative } from '@/lib/utils';

type Search = {
  view?: 'workload';
  semesterId?: string;
  departmentId?: string;
  status?: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
  q?: string;
  unstaffed?: true;
  add?: true;
};

const flag = (v: unknown) =>
  v === true || v === 'true' || v === 1 || v === '1' ? true : undefined;

export const Route = createFileRoute('/_app/admin/teaching/')({
  validateSearch: (s: Record<string, unknown>): Search => ({
    view: s.view === 'workload' ? 'workload' : undefined,
    semesterId: typeof s.semesterId === 'string' ? s.semesterId : undefined,
    departmentId: typeof s.departmentId === 'string' ? s.departmentId : undefined,
    status: ['DRAFT', 'PUBLISHED', 'ARCHIVED'].includes(s.status as string)
      ? (s.status as Search['status'])
      : undefined,
    q: typeof s.q === 'string' ? s.q : undefined,
    unstaffed: flag(s.unstaffed),
    add: flag(s.add),
  }),
  component: TeachingPage,
});

const label = (s: string) => s[0] + s.slice(1).toLowerCase();

function TeachingPage() {
  const search = Route.useSearch();
  const role = useAdminRole();
  const navigate = useNavigate({ from: Route.fullPath });
  const set = (p: Partial<Search>) =>
    void navigate({ search: (s) => ({ ...s, ...p }), replace: true });
  return (
    <>
      <ConsoleHeader
        title="Courses and teaching"
        trail={[{ label: 'Courses and teaching' }]}
        actions={
          <div className="flex items-center gap-2">
            <Segmented
              label="View"
              value={search.view ?? 'courses'}
              onChange={(v) => set({ view: v === 'workload' ? 'workload' : undefined })}
              options={[
                { value: 'courses', label: 'Courses' },
                { value: 'workload', label: 'Teacher workload' },
              ]}
            />
            {role.institution && (
              <Button size="sm" onClick={() => set({ add: true })}>
                <Plus aria-hidden />
                New course
              </Button>
            )}
          </div>
        }
      />
      {search.view === 'workload' ? <Workload /> : <Courses search={search} set={set} />}
      {search.add && role.institution && (
        <NewCourseDialog onClose={() => set({ add: undefined })} />
      )}
    </>
  );
}

function Courses({ search, set }: { search: Search; set: (p: Partial<Search>) => void }) {
  const structure = useQuery(adminQueries.structure());
  const [q, setQ] = useState(search.q ?? '');
  useEffect(() => {
    const t = setTimeout(() => (search.q ?? '') !== q && set({ q: q || undefined }), 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);
  const courses = useQuery(
    adminQueries.courses({
      semesterId: search.semesterId,
      departmentId: search.departmentId,
      status: search.status,
      q: search.q,
      unstaffed: search.unstaffed ? '1' : undefined,
    }),
  );
  const semesters = (structure.data?.years ?? []).flatMap((y) =>
    y.semesters.map((m) => ({ ...m, year: y.label })),
  );
  return (
    <Panel
      flush
      actions={
        <>
          <SearchBox value={q} onChange={setQ} placeholder="Code or title" className="w-60" />
          <Select
            label="Semester"
            value={search.semesterId ?? ''}
            onChange={(e) => set({ semesterId: e.target.value || undefined })}
          >
            <option value="">All terms</option>
            {semesters.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label} · {m.year}
              </option>
            ))}
          </Select>
          {(structure.data?.departments.length ?? 0) > 1 && (
            <Select
              label="Department"
              value={search.departmentId ?? ''}
              onChange={(e) => set({ departmentId: e.target.value || undefined })}
            >
              <option value="">All departments</option>
              {structure.data!.departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.code}
                </option>
              ))}
            </Select>
          )}
          <Select
            label="Status"
            value={search.status ?? ''}
            onChange={(e) => set({ status: (e.target.value || undefined) as Search['status'] })}
          >
            <option value="">Any status</option>
            <option value="DRAFT">Draft</option>
            <option value="PUBLISHED">Published</option>
            <option value="ARCHIVED">Archived</option>
          </Select>
          <Button
            size="sm"
            variant={search.unstaffed ? 'default' : 'outline'}
            onClick={() => set({ unstaffed: search.unstaffed ? undefined : true })}
          >
            Without a teacher
          </Button>
        </>
      }
    >
      <QueryView query={courses} skeleton={<Skeleton className="m-5 h-80 rounded-tile" />}>
        {(rows) =>
          rows.length ? (
            <DataTable
              head={
                <>
                  <Th>Course</Th>
                  <Th>Department</Th>
                  <Th>Term</Th>
                  <Th>Teachers</Th>
                  <Th className="text-right">Students</Th>
                  <Th>Status</Th>
                </>
              }
            >
              {rows.map((c) => (
                <Tr key={c.id}>
                  <Td>
                    <Link
                      to="/admin/teaching/$courseId"
                      params={{ courseId: c.id }}
                      className="hover:underline"
                    >
                      <CourseTag course={c} />
                    </Link>
                  </Td>
                  <Td>
                    <Mono>{c.department.code}</Mono>
                  </Td>
                  <Td className="text-ink-muted">{c.semester}</Td>
                  <Td className="whitespace-normal">
                    {c.teachers.length ? (
                      c.teachers.map((t) => t.fullName).join(', ')
                    ) : (
                      <span className="text-warning">No teacher</span>
                    )}
                    {c.assistants.length > 0 && (
                      <span className="text-ink-muted"> + {c.assistants.length} assisting</span>
                    )}
                  </Td>
                  <Td className="text-right">{c.students}</Td>
                  <Td>
                    <StatusTag status={label(c.status)} />
                  </Td>
                </Tr>
              ))}
            </DataTable>
          ) : (
            <EmptyState
              icon={Landmark}
              title="No courses"
              description="No course matches these filters."
              className="m-5"
            />
          )
        }
      </QueryView>
    </Panel>
  );
}

function Workload() {
  const q = useQuery(adminQueries.workload());
  return (
    <Panel
      title="Teacher workload"
      description="Courses, students and sessions per teacher; the review column is work waiting on them now"
      flush
    >
      <QueryView query={q} skeleton={<Skeleton className="m-5 h-80 rounded-tile" />}>
        {(rows) => {
          const max = Math.max(1, ...rows.map((r) => r.students));
          return (
            <DataTable
              head={
                <>
                  <Th>Teacher</Th>
                  <Th>Department</Th>
                  <Th className="text-right">Courses</Th>
                  <Th>Students</Th>
                  <Th className="text-right">Sessions next 7 days</Th>
                  <Th className="text-right">Registers taken (30 d)</Th>
                  <Th className="text-right">To review</Th>
                  <Th className="text-right">Actions (30 d)</Th>
                  <Th>Last sign-in</Th>
                </>
              }
            >
              {rows.map((r) => (
                <Tr
                  key={r.teacher.id}
                  className={r.teacher.status !== 'ACTIVE' ? 'text-ink-muted' : undefined}
                >
                  <Td>
                    <Person
                      name={r.teacher.fullName}
                      sub={r.teacher.employeeNo ?? r.teacher.username}
                      to="/admin/people/$userId"
                      params={{ userId: r.teacher.id }}
                    />
                  </Td>
                  <Td>{r.department?.code ?? '—'}</Td>
                  <Td className="text-right">
                    {r.courses}
                    {r.assisting > 0 && <span className="text-ink-faint"> +{r.assisting}</span>}
                  </Td>
                  <Td>
                    <span className="flex items-center gap-2">
                      <span className="relative h-1.5 w-20 overflow-hidden rounded-full bg-shell">
                        <span
                          className="absolute inset-y-0 left-0 rounded-full bg-accent"
                          style={{ width: `${(r.students / max) * 100}%` }}
                        />
                      </span>
                      <span className="tabular">{r.students}</span>
                    </span>
                  </Td>
                  <Td className="text-right">{r.sessionsWeek}</Td>
                  <Td className="text-right">{r.sessionsTaken30}</Td>
                  <Td className={cn('text-right', r.toReview > 25 && 'font-semibold text-warning')}>
                    {r.toReview}
                  </Td>
                  <Td className="text-right">{r.actions30}</Td>
                  <Td className="text-ink-muted">
                    {r.lastLoginAt ? formatRelative(r.lastLoginAt) : 'Never'}
                  </Td>
                </Tr>
              ))}
            </DataTable>
          );
        }}
      </QueryView>
    </Panel>
  );
}

type NewCourse = {
  code: string;
  title: string;
  departmentId: string;
  semesterId: string;
  credits: number | null;
  assessment: 'THEORY' | 'PRACTICAL';
  teacherId: string;
};

function NewCourseDialog({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const structure = useQuery(adminQueries.structure());
  const teachers = useQuery(
    adminQueries.users({ kind: 'TEACHER', status: 'ACTIVE', pageSize: 200 }),
  );
  const semesters = (structure.data?.years ?? []).flatMap((y) =>
    y.semesters
      .filter((m) => m.status === 'PLANNED' || m.status === 'ACTIVE')
      .map((m) => ({ ...m, year: y.label })),
  );
  const { draft, set } = useDraft<NewCourse>({
    code: '',
    title: '',
    departmentId: structure.data?.departments[0]?.id ?? '',
    semesterId: semesters.find((m) => m.status === 'ACTIVE')?.id ?? semesters[0]?.id ?? '',
    credits: 3,
    assessment: 'THEORY',
    teacherId: '',
  });
  const save = useAdminAction(
    (b: NewCourse) =>
      adminApi.post<{ id: string }>('/courses', { ...b, teacherId: b.teacherId || null }),
    {
      success: 'Course created as a draft',
      onDone: (r) => {
        onClose();
        void navigate({ to: '/admin/teaching/$courseId', params: { courseId: r.id } });
      },
    },
  );
  const e = save.errors;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title="New course"
        description="Created as a draft. The teacher adds modules and content; you assign people."
        className="max-w-[600px]"
      >
        <form
          className="mt-5 grid gap-4"
          onSubmit={(ev) => {
            ev.preventDefault();
            save.mutate({
              ...draft,
              departmentId: draft.departmentId || structure.data?.departments[0]?.id || '',
              semesterId: draft.semesterId || semesters[0]?.id || '',
            });
          }}
        >
          <FieldGrid>
            <TextField
              id="c-code"
              label="Code"
              placeholder="CHE601"
              value={draft.code}
              error={e.code}
              onChange={(v) => set('code', v.toUpperCase())}
            />
            <TextField
              id="c-title"
              label="Title"
              value={draft.title}
              error={e.title}
              onChange={(v) => set('title', v)}
            />
            <SelectField
              id="c-dept"
              label="Department"
              value={draft.departmentId || structure.data?.departments[0]?.id || ''}
              error={e.departmentId}
              onChange={(v) => set('departmentId', v)}
            >
              {(structure.data?.departments ?? []).map((d) => (
                <option key={d.id} value={d.id}>
                  {d.code} · {d.name}
                </option>
              ))}
            </SelectField>
            <SelectField
              id="c-sem"
              label="Semester"
              value={draft.semesterId || semesters[0]?.id || ''}
              error={e.semesterId}
              onChange={(v) => set('semesterId', v)}
            >
              {semesters.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label} · {m.year}
                </option>
              ))}
            </SelectField>
            <SelectField
              id="c-kind"
              label="Assessment"
              value={draft.assessment}
              onChange={(v) => set('assessment', v as NewCourse['assessment'])}
            >
              <option value="THEORY">Theory</option>
              <option value="PRACTICAL">Practical (lab)</option>
            </SelectField>
            <NumberField
              id="c-credits"
              label="Credits"
              min={0}
              max={30}
              value={draft.credits}
              error={e.credits}
              onChange={(v) => set('credits', v)}
            />
          </FieldGrid>
          <SelectField
            id="c-teacher"
            label="Teacher (optional)"
            value={draft.teacherId}
            error={e.teacherId}
            onChange={(v) => set('teacherId', v)}
          >
            <option value="">Assign later</option>
            {(teachers.data?.rows ?? []).map((t) => (
              <option key={t.id} value={t.id}>
                {t.fullName} {t.department ? `· ${t.department.code}` : ''}
              </option>
            ))}
          </SelectField>
          <DialogActions>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={save.isPending}>
              Create course
            </Button>
          </DialogActions>
        </form>
      </DialogContent>
    </Dialog>
  );
}
