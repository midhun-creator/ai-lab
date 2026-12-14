import { ASSESSMENT_SCHEMES, type ClassOverview, type Tint } from '@ailab/contracts';
import { useQuery } from '@tanstack/react-query';
import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { Archive, EyeOff, Send } from 'lucide-react';
import { useState } from 'react';
import { toast } from '@/components/ui/toast';
import { actionError } from '@/components/review/review-parts';
import { ConfirmDialog } from '@/components/teaching/confirm-dialog';
import { TintPicker } from '@/components/teaching/tint-picker';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { FormField } from '@/components/ui/form-field';
import { Input, Textarea } from '@/components/ui/input';
import { layout, surface, text } from '@/design/system';
import { ApiError } from '@/lib/api';
import { teacherQueries, useUpdateClass } from '@/lib/teacher';
import { cn } from '@/lib/utils';

export const Route = createFileRoute('/_app/classes/$courseId/settings')({
  component: ClassSettings,
});

function ClassSettings() {
  const { courseId } = Route.useParams();
  const q = useQuery(teacherQueries.class(courseId));
  if (!q.data) return null;
  if (q.data.role !== 'TEACHER') {
    return (
      <Card className="p-6">
        <p className={text.caption}>Only the course teacher can change the course settings.</p>
      </Card>
    );
  }
  return (
    <div className={cn('stagger', layout.stack)}>
      <Visibility c={q.data} />
      <Details key={q.data.course.id} c={q.data} />
    </div>
  );
}

/** Who can see the class: draft while it's being prepared, published for students, archived when done. */
function Visibility({ c }: { c: ClassOverview }) {
  const update = useUpdateClass(c.course.id);
  const navigate = useNavigate();
  const [archiving, setArchiving] = useState(false);
  const status = c.course.status;
  const set = (next: 'DRAFT' | 'PUBLISHED', done: string) =>
    update.mutate(
      { status: next },
      { onSuccess: () => toast.success(done), onError: (e) => toast.error(actionError(e)) },
    );
  return (
    <Card>
      <CardHeader
        action={
          <Badge tone={status === 'PUBLISHED' ? 'success' : 'warning'}>
            {status === 'PUBLISHED' ? 'Published' : status === 'DRAFT' ? 'Draft' : 'Archived'}
          </Badge>
        }
      >
        <CardTitle>Who can see this course</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-4">
        <p className={cn(text.body, 'max-w-2xl')}>
          {status === 'PUBLISHED'
            ? `Open to its ${c.students} enrolled students: they see published modules, readings, assignments, experiments, papers, their attendance and their marks.`
            : `A draft. Students can't see it yet, so you can set up modules, students and sessions first. Publishing tells the ${c.students} enrolled students.`}
        </p>
        <div className="flex flex-wrap gap-2">
          {status !== 'PUBLISHED' ? (
            <Button
              onClick={() => set('PUBLISHED', 'Course published to students')}
              disabled={update.isPending}
            >
              <Send aria-hidden /> Publish to students
            </Button>
          ) : (
            <Button
              variant="outline"
              onClick={() => set('DRAFT', 'Course hidden from students')}
              disabled={update.isPending}
            >
              <EyeOff aria-hidden /> Hide from students
            </Button>
          )}
          <Button variant="ghost" onClick={() => setArchiving(true)} disabled={update.isPending}>
            <Archive aria-hidden /> Archive course
          </Button>
        </div>
        <ConfirmDialog
          open={archiving}
          onOpenChange={setArchiving}
          title={`Archive ${c.course.code}?`}
          description="The course leaves your lists and students' course lists. Its records (attendance, marks, submissions) are kept."
          confirm="Archive"
          done="Course archived"
          onConfirm={async () => {
            await update.mutateAsync({ status: 'ARCHIVED' });
            void navigate({ to: '/classes' });
          }}
        />
      </CardContent>
    </Card>
  );
}

function Details({ c }: { c: ClassOverview }) {
  const update = useUpdateClass(c.course.id);
  const [title, setTitle] = useState(c.course.title);
  const [code, setCode] = useState(c.course.code);
  const [description, setDescription] = useState(c.course.description);
  const [credits, setCredits] = useState(c.course.credits == null ? '' : String(c.course.credits));
  const [tint, setTint] = useState<Tint>(c.course.tint);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const scheme = ASSESSMENT_SCHEMES[c.course.kind];
  const dirty =
    title !== c.course.title ||
    code !== c.course.code ||
    description !== c.course.description ||
    credits !== (c.course.credits == null ? '' : String(c.course.credits)) ||
    tint !== c.course.tint;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Details</CardTitle>
      </CardHeader>
      <CardContent>
        <form
          noValidate
          className="grid max-w-3xl gap-5"
          onSubmit={(e) => {
            e.preventDefault();
            const cr = credits === '' ? null : Number(credits);
            update.mutate(
              { title, code, description, credits: cr, tint },
              {
                onSuccess: () => {
                  setErrors({});
                  toast.success('Course details saved');
                },
                onError: (err) => {
                  if (err instanceof ApiError && err.fieldErrors.length)
                    setErrors(Object.fromEntries(err.fieldErrors.map((f) => [f.path, f.message])));
                  toast.error(actionError(err));
                },
              },
            );
          }}
        >
          <div className="grid gap-5 sm:grid-cols-[1fr_12rem]">
            <FormField id="set-title" label="Title" error={errors.title}>
              <Input
                id="set-title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                aria-invalid={!!errors.title}
              />
            </FormField>
            <FormField id="set-code" label="Course code" error={errors.code}>
              <Input
                id="set-code"
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                className="font-mono"
                aria-invalid={!!errors.code}
              />
            </FormField>
          </div>
          <FormField id="set-desc" label="Description">
            <Textarea
              id="set-desc"
              rows={4}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </FormField>
          <div className="grid gap-5 sm:grid-cols-[10rem_1fr]">
            <FormField id="set-credits" label="Credits" error={errors.credits}>
              <Input
                id="set-credits"
                type="number"
                min={0}
                max={20}
                value={credits}
                onChange={(e) => setCredits(e.target.value)}
              />
            </FormField>
            <div className="grid gap-2.5">
              <span className={text.label}>Colour</span>
              <TintPicker value={tint} onChange={setTint} />
            </div>
          </div>
          <dl className={cn(surface.well, 'grid gap-3 p-4 sm:grid-cols-3')}>
            {[
              ['Semester', c.course.semester],
              ['Department', c.course.department],
              ['Internal marks', `${scheme.label} · out of ${scheme.total}`],
            ].map(([k, v]) => (
              <div key={k}>
                <dt className={text.label}>{k}</dt>
                <dd className={cn(text.body, 'mt-1')}>{v}</dd>
              </div>
            ))}
          </dl>
          <div>
            <Button type="submit" disabled={!dirty || update.isPending}>
              {update.isPending ? 'Saving…' : 'Save details'}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
