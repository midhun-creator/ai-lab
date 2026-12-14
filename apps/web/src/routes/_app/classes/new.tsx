import { ASSESSMENT_SCHEMES, type ClassOptions, type Tint } from '@ailab/contracts';
import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { ArrowLeft } from 'lucide-react';
import { useState } from 'react';
import { toast } from '@/components/ui/toast';
import { actionError } from '@/components/review/review-parts';
import { PageHeader } from '@/components/shell/page-header';
import { TintPicker } from '@/components/teaching/tint-picker';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { FormField } from '@/components/ui/form-field';
import { Input, Textarea } from '@/components/ui/input';
import { BackLink, QueryView } from '@/components/ui/query-view';
import { Segmented } from '@/components/ui/segmented';
import { Skeleton } from '@/components/ui/skeleton';
import { field, layout, text, tint as tintBg } from '@/design/system';
import { ApiError } from '@/lib/api';
import { teacherQueries, useCreateClass } from '@/lib/teacher';
import { cn } from '@/lib/utils';

export const Route = createFileRoute('/_app/classes/new')({
  component: NewClassPage,
});

function NewClassPage() {
  const q = useQuery(teacherQueries.classOptions());
  return (
    <>
      <PageHeader
        eyebrow={
          <Link to="/classes">
            <BackLink>
              <ArrowLeft className="size-4" aria-hidden /> Courses
            </BackLink>
          </Link>
        }
        title="New course"
        subtitle="It starts as a draft: set it up, add students, then publish it to them."
      />
      <QueryView query={q} skeleton={<Skeleton className="h-[520px] rounded-card" />}>
        {(o) => <ClassForm o={o} />}
      </QueryView>
    </>
  );
}

function ClassForm({ o }: { o: ClassOptions }) {
  const navigate = useNavigate();
  const create = useCreateClass();
  const current = o.semesters.find((s) => s.current) ?? o.semesters[0];
  const [title, setTitle] = useState('');
  const [code, setCode] = useState('');
  const [kind, setKind] = useState<'THEORY' | 'PRACTICAL'>('THEORY');
  const [departmentId, setDepartmentId] = useState(o.departmentId ?? o.departments[0]?.id ?? '');
  const [semesterId, setSemesterId] = useState(current?.id ?? '');
  const [credits, setCredits] = useState('3');
  const [description, setDescription] = useState('');
  const [tint, setTint] = useState<Tint>('sage');
  const [errors, setErrors] = useState<Record<string, string>>({});

  if (!o.semesters.length || !o.departments.length) {
    return (
      <Card className="p-6">
        <p className={text.caption}>
          There is no open semester or department to put a course in yet. Ask your administrator to
          set up the academic year.
        </p>
      </Card>
    );
  }

  const submit = () => {
    const e: Record<string, string> = {};
    if (!title.trim()) e.title = 'Give it a title.';
    if (!/^[A-Za-z0-9][A-Za-z0-9-]{1,15}$/.test(code.trim()))
      e.code = 'Letters, digits and dashes, 2 to 16 characters.';
    const cr = credits === '' ? null : Number(credits);
    if (cr != null && (!Number.isInteger(cr) || cr < 0 || cr > 20))
      e.credits = 'Whole credits, 0 to 20.';
    setErrors(e);
    if (Object.keys(e).length) return;
    create.mutate(
      { title, code, kind, departmentId, semesterId, credits: cr, description, tint },
      {
        onSuccess: (r) => {
          toast.success('Course created as a draft');
          void navigate({ to: '/classes/$courseId', params: { courseId: r.id } });
        },
        onError: (err) => {
          if (err instanceof ApiError && err.fieldErrors.length)
            setErrors(Object.fromEntries(err.fieldErrors.map((f) => [f.path, f.message])));
          toast.error(actionError(err));
        },
      },
    );
  };

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      className={cn('stagger grid grid-cols-1 items-start xl:grid-cols-12', layout.gap)}
    >
      <Card className="xl:col-span-8">
        <CardHeader>
          <CardTitle>About the course</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-5">
          <div className="grid gap-5 sm:grid-cols-[1fr_12rem]">
            <FormField id="class-title" label="Title" error={errors.title}>
              <Input
                id="class-title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Operating Systems"
                aria-invalid={!!errors.title}
                autoFocus
              />
            </FormField>
            <FormField id="class-code" label="Course code" error={errors.code}>
              <Input
                id="class-code"
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                placeholder="e.g. CHE605"
                aria-invalid={!!errors.code}
                className="font-mono"
              />
            </FormField>
          </div>
          <FormField
            id="class-desc"
            label="Description (optional)"
            hint="Shown at the top of the course for students."
          >
            <Textarea
              id="class-desc"
              rows={4}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </FormField>
          <div className="grid gap-2">
            <span className={text.label}>Internal marks</span>
            <Segmented
              label="Internal marks"
              value={kind}
              onChange={setKind}
              options={(['THEORY', 'PRACTICAL'] as const).map((k) => ({
                value: k,
                label: `${ASSESSMENT_SCHEMES[k].label} · out of ${ASSESSMENT_SCHEMES[k].total}`,
              }))}
            />
            <p className={text.meta}>
              Picks the marks scheme:{' '}
              {ASSESSMENT_SCHEMES[kind].components.map((c) => c.label).join(', ')}. It can't be
              changed later.
            </p>
          </div>
        </CardContent>
      </Card>
      <div className={cn('xl:sticky xl:top-4 xl:col-span-4', layout.stack)}>
        <Card className="grid gap-5 p-6">
          <FormField id="class-sem" label="Semester">
            <select
              id="class-sem"
              className={field}
              value={semesterId}
              onChange={(e) => setSemesterId(e.target.value)}
            >
              {o.semesters.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label} · {s.year}
                  {s.current ? ' (now)' : ''}
                </option>
              ))}
            </select>
          </FormField>
          <FormField id="class-dept" label="Department">
            <select
              id="class-dept"
              className={field}
              value={departmentId}
              onChange={(e) => setDepartmentId(e.target.value)}
            >
              {o.departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </FormField>
          <FormField id="class-credits" label="Credits (optional)" error={errors.credits}>
            <Input
              id="class-credits"
              type="number"
              min={0}
              max={20}
              value={credits}
              onChange={(e) => setCredits(e.target.value)}
              className="w-28"
              aria-invalid={!!errors.credits}
            />
          </FormField>
          <div className="grid gap-2.5">
            <span className={text.label}>Colour</span>
            <TintPicker value={tint} onChange={setTint} />
            <span
              className={cn(
                'inline-flex w-fit items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold',
                tintBg[tint],
              )}
            >
              {code.trim() || 'CODE'}
            </span>
          </div>
          <Button type="submit" disabled={create.isPending}>
            {create.isPending ? 'Creating…' : 'Create course'}
          </Button>
        </Card>
      </div>
    </form>
  );
}
