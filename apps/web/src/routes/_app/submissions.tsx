import {
  SUBMISSION_STAGE_LABEL,
  type StudentSubmissionItem,
  type SubmissionKind,
  type SubmissionStage,
} from '@ailab/contracts';
import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { ChevronRight, FileText, FlaskConical, Inbox, Search } from 'lucide-react';
import { useMemo } from 'react';
import { CourseTag } from '@/components/learning/course-tag';
import { PageHeader } from '@/components/shell/page-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { IconTile } from '@/components/ui/icon-tile';
import { Input } from '@/components/ui/input';
import { QueryView } from '@/components/ui/query-view';
import { Segmented } from '@/components/ui/segmented';
import { Skeleton } from '@/components/ui/skeleton';
import { field, layout, surface, text, type Tone } from '@/design/system';
import { formatDateTime } from '@/lib/dates';
import { studentQueries } from '@/lib/student';
import { cn } from '@/lib/utils';

const STAGES: SubmissionStage[] = ['DRAFT', 'SUBMITTED', 'IN_REVIEW', 'RETURNED', 'COMPLETED'];
const STAGE_TONE: Record<SubmissionStage, Tone> = {
  DRAFT: 'neutral',
  SUBMITTED: 'info',
  IN_REVIEW: 'warning',
  RETURNED: 'danger',
  COMPLETED: 'success',
};
const SORTS = {
  updated: 'Recently updated',
  oldest: 'Oldest first',
  title: 'Title A–Z',
  course: 'Course',
} as const;
type Sort = keyof typeof SORTS;
type Kind = 'all' | SubmissionKind;

interface Search {
  q?: string;
  course?: string;
  kind?: Kind;
  stage?: SubmissionStage;
  sort?: Sort;
}

export const Route = createFileRoute('/_app/submissions')({
  validateSearch: (s: Record<string, unknown>): Search => ({
    q: typeof s.q === 'string' && s.q ? s.q : undefined,
    course: typeof s.course === 'string' && s.course ? s.course : undefined,
    kind: s.kind === 'ASSIGNMENT' || s.kind === 'LAB' ? s.kind : undefined,
    stage: STAGES.includes(s.stage as SubmissionStage) ? (s.stage as SubmissionStage) : undefined,
    sort: typeof s.sort === 'string' && s.sort in SORTS ? (s.sort as Sort) : undefined,
  }),
  component: SubmissionsPage,
});

/** Everything the student has started or handed in: assignments and lab code together. */
function SubmissionsPage() {
  const q = useQuery(studentQueries.submissions());
  return (
    <>
      <PageHeader
        title="My submissions"
        subtitle="Assignments and lab work across your courses, with marks and feedback once released"
      />
      <QueryView query={q} skeleton={<Skeleton className="h-[480px] rounded-card" />}>
        {(items) => <Submissions items={items} />}
      </QueryView>
    </>
  );
}

function Submissions({ items }: { items: StudentSubmissionItem[] }) {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const set = (patch: Partial<Search>) =>
    void navigate({ search: (s: Search) => ({ ...s, ...patch }), replace: true });
  const kind = search.kind ?? 'all';
  const sort = search.sort ?? 'updated';

  const courses = useMemo(
    () =>
      [...new Map(items.map((i) => [i.course.id, i.course])).values()].sort((a, b) =>
        a.code.localeCompare(b.code),
      ),
    [items],
  );
  const counts = useMemo(
    () => Object.fromEntries(STAGES.map((s) => [s, items.filter((i) => i.stage === s).length])),
    [items],
  );
  const shown = useMemo(() => {
    const t = search.q?.trim().toLowerCase() ?? '';
    const list = items.filter(
      (i) =>
        (!search.course || i.course.id === search.course) &&
        (kind === 'all' || i.kind === kind) &&
        (!search.stage || i.stage === search.stage) &&
        (!t ||
          i.title.toLowerCase().includes(t) ||
          i.course.code.toLowerCase().includes(t) ||
          i.course.title.toLowerCase().includes(t)),
    );
    const by: Record<Sort, (a: StudentSubmissionItem, b: StudentSubmissionItem) => number> = {
      updated: (a, b) => b.updatedAt.localeCompare(a.updatedAt),
      oldest: (a, b) => a.updatedAt.localeCompare(b.updatedAt),
      title: (a, b) => a.title.localeCompare(b.title),
      course: (a, b) =>
        a.course.code.localeCompare(b.course.code) || b.updatedAt.localeCompare(a.updatedAt),
    };
    return list.sort(by[sort]);
  }, [items, search.q, search.course, search.stage, kind, sort]);

  if (!items.length)
    return (
      <Card className="p-3">
        <EmptyState
          icon={Inbox}
          title="Nothing submitted yet"
          description="Assignments you start and lab code you send to your teacher will appear here."
        />
      </Card>
    );

  const filtered = !!(search.q || search.course || search.stage || search.kind);
  return (
    <div className={layout.stack}>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Filter by status">
        <StageChip
          label="All"
          n={items.length}
          on={!search.stage}
          onClick={() => set({ stage: undefined })}
        />
        {STAGES.map((s) => (
          <StageChip
            key={s}
            label={SUBMISSION_STAGE_LABEL[s]}
            n={counts[s]!}
            on={search.stage === s}
            onClick={() => set({ stage: search.stage === s ? undefined : s })}
          />
        ))}
      </div>

      <Card className="flex flex-wrap items-center gap-3 p-4">
        <label className="relative min-w-0 flex-1 basis-56">
          <span className="sr-only">Search submissions</span>
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-ink-faint"
            aria-hidden
          />
          <Input
            value={search.q ?? ''}
            onChange={(e) => set({ q: e.target.value || undefined })}
            placeholder="Title or course"
            className="pl-10"
          />
        </label>
        <select
          aria-label="Course"
          value={search.course ?? ''}
          onChange={(e) => set({ course: e.target.value || undefined })}
          className={cn(field, 'w-auto min-w-40 pr-8')}
        >
          <option value="">All courses</option>
          {courses.map((c) => (
            <option key={c.id} value={c.id}>
              {c.code} · {c.title}
            </option>
          ))}
        </select>
        <Segmented
          label="Submission type"
          value={kind}
          onChange={(k) => set({ kind: k === 'all' ? undefined : k })}
          options={[
            { value: 'all', label: 'All' },
            { value: 'ASSIGNMENT', label: 'Assignments' },
            { value: 'LAB', label: 'Lab' },
          ]}
        />
        <select
          aria-label="Sort by"
          value={sort}
          onChange={(e) =>
            set({ sort: e.target.value === 'updated' ? undefined : (e.target.value as Sort) })
          }
          className={cn(field, 'w-auto pr-8')}
        >
          {Object.entries(SORTS).map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
      </Card>

      {shown.length ? (
        <Card className="p-2">
          <p className={cn(text.meta, 'px-3 pt-2 pb-1')} aria-live="polite">
            {shown.length} of {items.length}
          </p>
          <ul>
            {shown.map((i) => (
              <Row key={`${i.kind}:${i.id}`} i={i} />
            ))}
          </ul>
        </Card>
      ) : (
        <Card className="p-3">
          <EmptyState icon={Search} title="No matches" description="Nothing fits these filters." />
          {filtered && (
            <div className="flex justify-center pb-3">
              <Button
                variant="outline"
                size="sm"
                onClick={() => void navigate({ search: { sort: search.sort }, replace: true })}
              >
                Clear filters
              </Button>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}

function StageChip({
  label,
  n,
  on,
  onClick,
}: {
  label: string;
  n: number;
  on: boolean;
  onClick: () => void;
}) {
  return (
    <Button variant={on ? 'default' : 'soft'} size="sm" aria-pressed={on} onClick={onClick}>
      {label}
      <span className="tabular opacity-70">{n}</span>
    </Button>
  );
}

function Row({ i }: { i: StudentSubmissionItem }) {
  const body = (
    <>
      <IconTile
        icon={i.kind === 'LAB' ? FlaskConical : FileText}
        tone={i.kind === 'LAB' ? 'sage' : 'blue'}
        size="sm"
      />
      <span className="min-w-0 flex-1 basis-64">
        <span className={cn(text.bodyStrong, 'block truncate')}>{i.title}</span>
        <span className={text.meta}>
          {i.kind === 'LAB' ? 'Lab' : 'Assignment'}
          {i.submittedAt
            ? ` · submitted ${formatDateTime(i.submittedAt)}${i.version > 1 ? ` (version ${i.version})` : ''}`
            : ' · not sent yet'}
          {i.late && ' · late'}
          {i.updatedAt !== i.submittedAt && ` · updated ${formatDateTime(i.updatedAt)}`}
        </span>
        {i.feedback && (
          <span className={cn(text.meta, 'mt-1 block truncate text-ink')}>
            <span className="font-semibold">Feedback:</span> {i.feedback}
          </span>
        )}
      </span>
      <CourseTag course={i.course} />
      <span className={cn(text.bodyStrong, 'w-20 text-right tabular')}>
        {i.marks != null ? (
          <>
            {i.marks}
            <span className={text.meta}>/{i.maxMarks}</span>
          </>
        ) : (
          <span className={text.meta} aria-label="No marks yet">
            —
          </span>
        )}
      </span>
      <Badge tone={STAGE_TONE[i.stage]} title={SUBMISSION_STAGE_LABEL[i.stage]}>
        {i.status}
      </Badge>
      <ChevronRight className="size-4 text-ink-faint" aria-hidden />
    </>
  );
  const cls = cn(surface.row, 'flex flex-wrap items-center gap-x-4 gap-y-2 px-3 py-3');
  return (
    <li className={surface.divider}>
      {i.kind === 'ASSIGNMENT' ? (
        <Link to="/assignments/$assignmentId" params={{ assignmentId: i.id }} className={cls}>
          {body}
        </Link>
      ) : (
        <Link
          to="/courses/$courseId/experiments/$experimentId"
          params={{ courseId: i.course.id, experimentId: i.id }}
          className={cls}
        >
          {body}
        </Link>
      )}
    </li>
  );
}
