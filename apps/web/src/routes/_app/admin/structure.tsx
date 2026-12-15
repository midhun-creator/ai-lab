import type {
  AcademicYearRequest,
  AdminBatch,
  AdminProgram,
  AdminSemester,
  AdminStructure,
  AdminYear,
  BatchRequest,
  ProgramRequest,
  SemesterRequest,
} from '@ailab/contracts';
import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import {
  Archive,
  ArrowUpRight,
  GraduationCap,
  MoreHorizontal,
  Pencil,
  Plus,
  RotateCcw,
} from 'lucide-react';
import { useState } from 'react';
import {
  Confirm,
  ConsoleHeader,
  DataTable,
  Mono,
  Panel,
  StatusTag,
  Td,
  Th,
  Tr,
} from '@/components/admin/console';
import {
  AreaField,
  FieldGrid,
  NumberField,
  SelectField,
  TextField,
  useDraft,
} from '@/components/admin/forms';
import { Button } from '@/components/ui/button';
import { Dialog, DialogActions, DialogContent } from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { EmptyState } from '@/components/ui/empty-state';
import { QueryView } from '@/components/ui/query-view';
import { Segmented } from '@/components/ui/segmented';
import { Skeleton } from '@/components/ui/skeleton';
import { layout, text } from '@/design/system';
import { formatDate } from '@/lib/dates';
import { adminApi, adminQueries, LEVEL_LABEL, PERIOD_LABEL, useAdminAction } from '@/lib/admin';
import { cn } from '@/lib/utils';

type Tab = 'calendar' | 'programs' | 'classes';

export const Route = createFileRoute('/_app/admin/structure')({
  validateSearch: (s: Record<string, unknown>): { tab?: Tab } => ({
    tab: s.tab === 'programs' || s.tab === 'classes' ? s.tab : undefined,
  }),
  component: StructurePage,
});

function StructurePage() {
  const q = useQuery(adminQueries.structure());
  const tab = Route.useSearch().tab ?? 'calendar';
  const navigate = useNavigate({ from: Route.fullPath });
  return (
    <>
      <ConsoleHeader
        title="Academic structure"
        trail={[{ label: 'Academic structure' }]}
        actions={
          <Segmented
            label="Part"
            value={tab}
            onChange={(t) =>
              void navigate({ search: { tab: t === 'calendar' ? undefined : t }, replace: true })
            }
            options={[
              { value: 'calendar', label: 'Calendar' },
              { value: 'programs', label: 'Programs' },
              { value: 'classes', label: 'Classes' },
            ]}
          />
        }
      />
      <QueryView query={q} skeleton={<Skeleton className="h-[480px] rounded-card" />}>
        {(s) =>
          tab === 'calendar' ? (
            <Calendar s={s} />
          ) : tab === 'programs' ? (
            <Programs s={s} />
          ) : (
            <Classes s={s} />
          )
        }
      </QueryView>
    </>
  );
}

/* ───────────── calendar ───────────── */

function Calendar({ s }: { s: AdminStructure }) {
  const [year, setYear] = useState<AdminYear | 'new' | null>(null);
  const [sem, setSem] = useState<{ year: AdminYear; sem?: AdminSemester } | null>(null);
  const [archive, setArchive] = useState<{
    kind: 'years' | 'semesters';
    id: string;
    label: string;
  } | null>(null);
  const run = useAdminAction(
    (a: { kind: 'years' | 'semesters'; id: string }) =>
      adminApi.post<{ courses: number; enrolments: number }>(`/${a.kind}/${a.id}/archive`),
    {
      success: (r) =>
        `Archived: ${r.courses} course${r.courses === 1 ? '' : 's'}, ${r.enrolments} enrolment${r.enrolments === 1 ? '' : 's'} completed`,
      onDone: () => setArchive(null),
    },
  );
  return (
    <div className={cn('stagger', layout.stack)}>
      {!s.canEditCalendar && <p className={text.caption}>The calendar is set by the Main Admin.</p>}
      {s.canEditCalendar && (
        <div>
          <Button size="sm" onClick={() => setYear('new')}>
            <Plus aria-hidden />
            New academic year
          </Button>
        </div>
      )}
      {s.years.map((y) => (
        <Panel
          key={y.id}
          title={
            <span className="flex items-center gap-3">
              <span className="text-lg font-semibold">{y.label}</span>
              <StatusTag status={PERIOD_LABEL[y.status]!} />
              <span className={text.meta}>
                {formatDate(y.startsOn)} – {formatDate(y.endsOn)}
              </span>
            </span>
          }
          actions={
            s.canEditCalendar &&
            y.status !== 'ARCHIVED' && (
              <>
                <Button size="sm" variant="outline" onClick={() => setSem({ year: y })}>
                  <Plus aria-hidden />
                  Semester
                </Button>
                <Button
                  size="icon-sm"
                  variant="outline"
                  aria-label={`Edit ${y.label}`}
                  onClick={() => setYear(y)}
                >
                  <Pencil aria-hidden />
                </Button>
                {y.status === 'CLOSED' && (
                  <Button
                    size="sm"
                    variant="danger"
                    onClick={() => setArchive({ kind: 'years', id: y.id, label: y.label })}
                  >
                    <Archive aria-hidden />
                    Archive
                  </Button>
                )}
              </>
            )
          }
          flush
        >
          {y.semesters.length ? (
            <DataTable
              head={
                <>
                  <Th>No.</Th>
                  <Th>Semester</Th>
                  <Th>Dates</Th>
                  <Th className="text-right">Courses</Th>
                  <Th>Status</Th>
                  <Th className="text-right">
                    <span className="sr-only">Actions</span>
                  </Th>
                </>
              }
            >
              {y.semesters.map((m) => (
                <Tr key={m.id}>
                  <Td>
                    <Mono>{m.number}</Mono>
                  </Td>
                  <Td className="font-medium">{m.label}</Td>
                  <Td className="text-ink-muted">
                    {formatDate(m.startsOn)} – {formatDate(m.endsOn)}
                  </Td>
                  <Td className="text-right">
                    <Link
                      to="/admin/teaching"
                      search={{ semesterId: m.id }}
                      className="hover:underline"
                    >
                      {m.courses}
                    </Link>
                  </Td>
                  <Td>
                    <StatusTag status={PERIOD_LABEL[m.status]!} />
                  </Td>
                  <Td className="text-right">
                    {s.canEditCalendar && m.status !== 'ARCHIVED' && (
                      <span className="inline-flex gap-1">
                        <Button
                          size="icon-sm"
                          variant="ghost"
                          aria-label={`Edit ${m.label}`}
                          onClick={() => setSem({ year: y, sem: m })}
                        >
                          <Pencil aria-hidden />
                        </Button>
                        {m.status === 'CLOSED' && (
                          <Button
                            size="icon-sm"
                            variant="ghost"
                            aria-label={`Archive ${m.label}`}
                            onClick={() =>
                              setArchive({ kind: 'semesters', id: m.id, label: m.label })
                            }
                          >
                            <Archive aria-hidden />
                          </Button>
                        )}
                      </span>
                    )}
                  </Td>
                </Tr>
              ))}
            </DataTable>
          ) : (
            <p className={cn('px-5 py-4', text.caption)}>No semesters yet.</p>
          )}
        </Panel>
      ))}
      {!s.years.length && (
        <EmptyState
          icon={GraduationCap}
          title="No academic years"
          description="Add the first academic year, then its semesters."
        />
      )}
      {year && <YearDialog year={year === 'new' ? null : year} onClose={() => setYear(null)} />}
      {sem && <SemesterDialog year={sem.year} sem={sem.sem} onClose={() => setSem(null)} />}
      <Confirm
        open={!!archive}
        onOpenChange={(o) => !o && setArchive(null)}
        title={`Archive ${archive?.label}?`}
        description="Its courses are archived and every active enrolment is marked completed. Students keep read access to their records. This can’t be undone from here."
        confirmLabel="Archive"
        danger
        pending={run.isPending}
        onConfirm={() => archive && run.mutate(archive)}
      />
    </div>
  );
}

const STATUS_OPTIONS = (['PLANNED', 'ACTIVE', 'CLOSED'] as const).map((v) => (
  <option key={v} value={v}>
    {PERIOD_LABEL[v]}
  </option>
));

function YearDialog({ year, onClose }: { year: AdminYear | null; onClose: () => void }) {
  const { draft, set } = useDraft<AcademicYearRequest>({
    label: year?.label ?? '',
    startsOn: year?.startsOn ?? '',
    endsOn: year?.endsOn ?? '',
    status: (year?.status as 'PLANNED') ?? 'PLANNED',
  });
  const save = useAdminAction(
    (b: AcademicYearRequest) =>
      year ? adminApi.put(`/years/${year.id}`, b) : adminApi.post('/years', b),
    {
      success: 'Academic year saved',
      onDone: onClose,
    },
  );
  const e = save.errors;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={year ? `Edit ${year.label}` : 'New academic year'}>
        <form
          className="mt-5 grid gap-4"
          onSubmit={(ev) => {
            ev.preventDefault();
            save.mutate(draft);
          }}
        >
          <TextField
            id="y-label"
            label="Label"
            placeholder="2026-27"
            value={draft.label}
            error={e.label}
            onChange={(v) => set('label', v)}
          />
          <FieldGrid>
            <TextField
              id="y-start"
              label="Starts"
              type="date"
              value={draft.startsOn}
              error={e.startsOn}
              onChange={(v) => set('startsOn', v)}
            />
            <TextField
              id="y-end"
              label="Ends"
              type="date"
              value={draft.endsOn}
              error={e.endsOn}
              onChange={(v) => set('endsOn', v)}
            />
          </FieldGrid>
          <SelectField
            id="y-status"
            label="Status"
            value={draft.status ?? 'PLANNED'}
            error={e.status}
            onChange={(v) => set('status', v as 'PLANNED')}
          >
            {STATUS_OPTIONS}
          </SelectField>
          <DialogActions>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={save.isPending}>
              Save
            </Button>
          </DialogActions>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function SemesterDialog({
  year,
  sem,
  onClose,
}: {
  year: AdminYear;
  sem?: AdminSemester;
  onClose: () => void;
}) {
  const next = (year.semesters.at(-1)?.number ?? 0) + 1;
  const { draft, set } = useDraft<SemesterRequest>({
    academicYearId: year.id,
    number: sem?.number ?? next,
    label: sem?.label ?? (next % 2 ? 'Odd semester' : 'Even semester'),
    startsOn: sem?.startsOn ?? '',
    endsOn: sem?.endsOn ?? '',
    status: (sem?.status as 'PLANNED') ?? 'PLANNED',
  });
  const save = useAdminAction(
    (b: SemesterRequest) =>
      sem ? adminApi.put(`/semesters/${sem.id}`, b) : adminApi.post('/semesters', b),
    {
      success: 'Semester saved',
      onDone: onClose,
    },
  );
  const e = save.errors;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title={sem ? `Edit ${sem.label}` : `New semester in ${year.label}`}
        description={`Dates must fall inside ${formatDate(year.startsOn)} – ${formatDate(year.endsOn)}.`}
      >
        <form
          className="mt-5 grid gap-4"
          onSubmit={(ev) => {
            ev.preventDefault();
            save.mutate(draft);
          }}
        >
          <FieldGrid>
            <NumberField
              id="s-no"
              label="Number"
              min={1}
              max={12}
              value={draft.number}
              error={e.number}
              onChange={(v) => set('number', v ?? 1)}
            />
            <TextField
              id="s-label"
              label="Name"
              value={draft.label}
              error={e.label}
              onChange={(v) => set('label', v)}
            />
            <TextField
              id="s-start"
              label="Starts"
              type="date"
              value={draft.startsOn}
              error={e.startsOn}
              onChange={(v) => set('startsOn', v)}
            />
            <TextField
              id="s-end"
              label="Ends"
              type="date"
              value={draft.endsOn}
              error={e.endsOn}
              onChange={(v) => set('endsOn', v)}
            />
          </FieldGrid>
          <SelectField
            id="s-status"
            label="Status"
            value={draft.status ?? 'PLANNED'}
            error={e.status}
            onChange={(v) => set('status', v as 'PLANNED')}
          >
            {STATUS_OPTIONS}
          </SelectField>
          <DialogActions>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={save.isPending}>
              Save
            </Button>
          </DialogActions>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/* ───────────── programs ───────────── */

function Programs({ s }: { s: AdminStructure }) {
  const [edit, setEdit] = useState<AdminProgram | 'new' | null>(null);
  const toggle = useAdminAction(
    (p: AdminProgram) => adminApi.put(`/programs/${p.id}/active`, { active: !p.active }),
    {
      success: (_, p) => (p.active ? 'Program archived' : 'Program restored'),
    },
  );
  return (
    <Panel
      title="Programs"
      description="Diplomas and degrees: their level, length and credits"
      actions={
        <Button size="sm" onClick={() => setEdit('new')}>
          <Plus aria-hidden />
          New program
        </Button>
      }
      flush
    >
      <DataTable
        head={
          <>
            <Th>Code</Th>
            <Th>Program</Th>
            <Th>Department</Th>
            <Th>Level</Th>
            <Th className="text-right">Semesters</Th>
            <Th className="text-right">Credits</Th>
            <Th className="text-right">Classes</Th>
            <Th className="text-right">Students</Th>
            <Th>Status</Th>
            <Th className="text-right">
              <span className="sr-only">Actions</span>
            </Th>
          </>
        }
      >
        {s.programs.map((p) => (
          <Tr key={p.id} className={p.active ? undefined : 'text-ink-muted'}>
            <Td>
              <Mono>{p.code}</Mono>
            </Td>
            <Td className="font-medium">{p.name}</Td>
            <Td>{p.department}</Td>
            <Td>{LEVEL_LABEL[p.level]}</Td>
            <Td className="text-right">{p.durationSemesters}</Td>
            <Td className="text-right">{p.totalCredits ?? '—'}</Td>
            <Td className="text-right">{p.batches}</Td>
            <Td className="text-right">{p.students}</Td>
            <Td>
              <StatusTag status={p.active ? 'Active' : 'Archived'} />
            </Td>
            <Td className="text-right">
              <span className="inline-flex gap-1">
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label={`Edit ${p.name}`}
                  onClick={() => setEdit(p)}
                >
                  <Pencil aria-hidden />
                </Button>
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label={p.active ? `Archive ${p.name}` : `Restore ${p.name}`}
                  disabled={toggle.isPending}
                  onClick={() => toggle.mutate(p)}
                >
                  {p.active ? <Archive aria-hidden /> : <RotateCcw aria-hidden />}
                </Button>
              </span>
            </Td>
          </Tr>
        ))}
      </DataTable>
      {!s.programs.length && <p className={cn('px-5 py-4', text.caption)}>No programs yet.</p>}
      {edit && (
        <ProgramDialog s={s} program={edit === 'new' ? null : edit} onClose={() => setEdit(null)} />
      )}
    </Panel>
  );
}

function ProgramDialog({
  s,
  program,
  onClose,
}: {
  s: AdminStructure;
  program: AdminProgram | null;
  onClose: () => void;
}) {
  const { draft, set } = useDraft<ProgramRequest>({
    departmentId: program?.departmentId ?? s.departments[0]?.id ?? '',
    name: program?.name ?? '',
    code: program?.code ?? '',
    level: program?.level ?? 'DIPLOMA',
    durationSemesters: program?.durationSemesters ?? 6,
    totalCredits: program?.totalCredits ?? null,
    description: program?.description ?? '',
  });
  const save = useAdminAction(
    (b: ProgramRequest) =>
      program ? adminApi.put(`/programs/${program.id}`, b) : adminApi.post('/programs', b),
    {
      success: 'Program saved',
      onDone: onClose,
    },
  );
  const e = save.errors;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title={program ? `Edit ${program.name}` : 'New program'}
        className="max-w-[600px]"
      >
        <form
          className="mt-5 grid gap-4"
          onSubmit={(ev) => {
            ev.preventDefault();
            save.mutate(draft);
          }}
        >
          <FieldGrid>
            <TextField
              id="pr-name"
              label="Name"
              placeholder="Diploma in Chemical Engineering"
              value={draft.name}
              error={e.name}
              onChange={(v) => set('name', v)}
            />
            <TextField
              id="pr-code"
              label="Code"
              placeholder="DCHE"
              value={draft.code}
              error={e.code}
              onChange={(v) => set('code', v.toUpperCase())}
            />
            <SelectField
              id="pr-dept"
              label="Department"
              value={draft.departmentId}
              error={e.departmentId}
              onChange={(v) => set('departmentId', v)}
            >
              {s.departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.code} · {d.name}
                </option>
              ))}
            </SelectField>
            <SelectField
              id="pr-level"
              label="Level"
              value={draft.level}
              error={e.level}
              onChange={(v) => set('level', v as ProgramRequest['level'])}
            >
              {Object.entries(LEVEL_LABEL).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </SelectField>
            <NumberField
              id="pr-sems"
              label="Semesters"
              min={1}
              max={12}
              value={draft.durationSemesters}
              error={e.durationSemesters}
              onChange={(v) => set('durationSemesters', v ?? 1)}
            />
            <NumberField
              id="pr-credits"
              label="Total credits (optional)"
              min={0}
              max={400}
              value={draft.totalCredits ?? null}
              error={e.totalCredits}
              onChange={(v) => set('totalCredits', v)}
            />
          </FieldGrid>
          <AreaField
            id="pr-desc"
            label="About (optional)"
            value={draft.description ?? ''}
            error={e.description}
            onChange={(v) => set('description', v)}
          />
          <DialogActions>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={save.isPending}>
              Save
            </Button>
          </DialogActions>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/* ───────────── classes (batches) ───────────── */

function Classes({ s }: { s: AdminStructure }) {
  const [edit, setEdit] = useState<AdminBatch | 'new' | null>(null);
  const [graduate, setGraduate] = useState<AdminBatch | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const promote = useAdminAction(
    (a: { b: AdminBatch; graduate: boolean }) =>
      adminApi.post<{ currentSemester: number; graduated: number }>(`/batches/${a.b.id}/promote`, {
        graduate: a.graduate,
      }),
    {
      success: (r, a) =>
        a.graduate
          ? `Class graduated; ${r.graduated} account${r.graduated === 1 ? '' : 's'} archived`
          : `Moved to semester ${r.currentSemester}`,
      onDone: () => setGraduate(null),
    },
  );
  const toggle = useAdminAction(
    (b: AdminBatch) => adminApi.put(`/batches/${b.id}/active`, { active: !b.active }),
    {
      success: (_, b) => (b.active ? 'Class archived' : 'Class restored'),
    },
  );
  const rows = s.batches.filter((b) => showArchived || b.active);
  return (
    <Panel
      title="Classes"
      description="Admission batches and their sections: who studies together, and in which semester"
      actions={
        <>
          <Button size="sm" variant="ghost" onClick={() => setShowArchived((v) => !v)}>
            {showArchived ? 'Hide archived' : 'Show archived'}
          </Button>
          <Button
            size="sm"
            onClick={() => setEdit('new')}
            disabled={!s.programs.some((p) => p.active)}
          >
            <Plus aria-hidden />
            New class
          </Button>
        </>
      }
      flush
    >
      <DataTable
        head={
          <>
            <Th>Program</Th>
            <Th>Batch</Th>
            <Th>Section</Th>
            <Th>Semester</Th>
            <Th className="text-right">Students</Th>
            <Th>Class teacher</Th>
            <Th>Status</Th>
            <Th className="text-right">
              <span className="sr-only">Actions</span>
            </Th>
          </>
        }
      >
        {rows.map((b) => {
          const last = b.currentSemester >= b.durationSemesters;
          return (
            <Tr key={b.id} className={b.active ? undefined : 'text-ink-muted'}>
              <Td>
                <Mono>{b.programCode}</Mono>
              </Td>
              <Td className="font-medium">
                {b.label}
                {b.admissionYear && (
                  <span className="text-ink-muted"> · admitted {b.admissionYear}</span>
                )}
              </Td>
              <Td>{b.section}</Td>
              <Td>
                <span className="tabular">
                  {b.currentSemester}{' '}
                  <span className="text-ink-faint">/ {b.durationSemesters}</span>
                </span>
              </Td>
              <Td className="text-right">
                <Link
                  to="/admin/people"
                  search={{ kind: 'STUDENT', batchId: b.id }}
                  className="hover:underline"
                >
                  {b.students}
                  {b.capacity ? <span className="text-ink-faint">/{b.capacity}</span> : null}
                </Link>
              </Td>
              <Td>{b.advisor?.fullName ?? <span className="text-warning">Not set</span>}</Td>
              <Td>
                <StatusTag status={b.active ? 'Active' : 'Archived'} />
              </Td>
              <Td className="text-right">
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      aria-label={`Actions for ${b.programCode} ${b.label} ${b.section}`}
                    >
                      <MoreHorizontal aria-hidden />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem onSelect={() => setEdit(b)}>
                      <Pencil aria-hidden />
                      Edit
                    </DropdownMenuItem>
                    {b.active && !last && (
                      <DropdownMenuItem onSelect={() => promote.mutate({ b, graduate: false })}>
                        <ArrowUpRight aria-hidden />
                        Move to semester {b.currentSemester + 1}
                      </DropdownMenuItem>
                    )}
                    {b.active && last && (
                      <DropdownMenuItem onSelect={() => setGraduate(b)}>
                        <GraduationCap aria-hidden />
                        Graduate
                      </DropdownMenuItem>
                    )}
                    <DropdownMenuItem onSelect={() => toggle.mutate(b)}>
                      {b.active ? <Archive aria-hidden /> : <RotateCcw aria-hidden />}
                      {b.active ? 'Archive' : 'Restore'}
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </Td>
            </Tr>
          );
        })}
      </DataTable>
      {!rows.length && <p className={cn('px-5 py-4', text.caption)}>No classes yet.</p>}
      {edit && (
        <BatchDialog s={s} batch={edit === 'new' ? null : edit} onClose={() => setEdit(null)} />
      )}
      <Confirm
        open={!!graduate}
        onOpenChange={(o) => !o && setGraduate(null)}
        title={`Graduate ${graduate?.programCode} ${graduate?.label} ${graduate?.section}?`}
        description={`The class finished its last semester. Its ${graduate?.students ?? 0} students’ accounts are archived (they can no longer sign in), their enrolments completed, and the class archived. Records stay.`}
        confirmLabel="Graduate class"
        danger
        pending={promote.isPending}
        onConfirm={() => graduate && promote.mutate({ b: graduate, graduate: true })}
      />
    </Panel>
  );
}

function BatchDialog({
  s,
  batch,
  onClose,
}: {
  s: AdminStructure;
  batch: AdminBatch | null;
  onClose: () => void;
}) {
  const teachers = useQuery(
    adminQueries.users({ kind: 'TEACHER', status: 'ACTIVE', pageSize: 200 }),
  );
  const programs = s.programs.filter((p) => p.active || p.id === batch?.programId);
  const { draft, set } = useDraft<BatchRequest>({
    programId: batch?.programId ?? programs[0]?.id ?? '',
    label: batch?.label ?? '',
    section: batch?.section ?? 'A',
    currentSemester: batch?.currentSemester ?? 1,
    admissionYear: batch?.admissionYear ?? new Date().getFullYear(),
    capacity: batch?.capacity ?? null,
    advisorId: batch?.advisor?.id ?? null,
  });
  const save = useAdminAction(
    (b: BatchRequest) =>
      batch ? adminApi.put(`/batches/${batch.id}`, b) : adminApi.post('/batches', b),
    {
      success: 'Class saved',
      onDone: onClose,
    },
  );
  const e = save.errors;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title={batch ? 'Edit class' : 'New class'}
        description="A batch admitted together; add one row per section."
        className="max-w-[600px]"
      >
        <form
          className="mt-5 grid gap-4"
          onSubmit={(ev) => {
            ev.preventDefault();
            save.mutate(draft);
          }}
        >
          <FieldGrid>
            <SelectField
              id="b-prog"
              label="Program"
              value={draft.programId}
              error={e.programId}
              onChange={(v) => set('programId', v)}
            >
              {programs.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.code} · {p.name}
                </option>
              ))}
            </SelectField>
            <TextField
              id="b-label"
              label="Batch"
              placeholder="2026-29"
              value={draft.label}
              error={e.label}
              onChange={(v) => set('label', v)}
            />
            <TextField
              id="b-section"
              label="Section"
              value={draft.section}
              error={e.section}
              onChange={(v) => set('section', v.toUpperCase())}
            />
            <NumberField
              id="b-sem"
              label="Current semester"
              min={1}
              max={12}
              value={draft.currentSemester}
              error={e.currentSemester}
              onChange={(v) => set('currentSemester', v ?? 1)}
            />
            <NumberField
              id="b-year"
              label="Admission year"
              min={1990}
              max={2100}
              value={draft.admissionYear ?? null}
              error={e.admissionYear}
              onChange={(v) => set('admissionYear', v)}
            />
            <NumberField
              id="b-cap"
              label="Seats (optional)"
              min={1}
              max={500}
              value={draft.capacity ?? null}
              error={e.capacity}
              onChange={(v) => set('capacity', v)}
            />
          </FieldGrid>
          <SelectField
            id="b-adv"
            label="Class teacher"
            value={draft.advisorId ?? ''}
            error={e.advisorId}
            onChange={(v) => set('advisorId', v || null)}
          >
            <option value="">Not set</option>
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
              Save
            </Button>
          </DialogActions>
        </form>
      </DialogContent>
    </Dialog>
  );
}
