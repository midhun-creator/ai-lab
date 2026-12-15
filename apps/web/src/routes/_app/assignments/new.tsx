import type { FileRef, TeacherCourse } from '@ailab/contracts';
import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link, redirect, useNavigate } from '@tanstack/react-router';
import { ArrowLeft, Send } from 'lucide-react';
import { type FormEvent, useMemo, useState } from 'react';
import { toast } from '@/components/ui/toast';
import { Markdown } from '@/components/learning/markdown';
import { PdfPicker } from '@/components/files/pdf-picker';
import { PageHeader } from '@/components/shell/page-header';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FormField } from '@/components/ui/form-field';
import { Input, Textarea } from '@/components/ui/input';
import { BackLink, QueryView } from '@/components/ui/query-view';
import { Segmented } from '@/components/ui/segmented';
import { Skeleton } from '@/components/ui/skeleton';
import { field, layout, surface, text } from '@/design/system';
import { ApiError } from '@/lib/api';
import { useMe } from '@/lib/auth-context';
import { uploadPdf } from '@/lib/files';
import { teacherQueries, useCreateAssignment } from '@/lib/teacher';
import { cn } from '@/lib/utils';

export const Route = createFileRoute('/_app/assignments/new')({
  beforeLoad: ({ context }) => {
    const me = context.auth?.state.me;
    if (!me?.roles.some((r) => r.role === 'TEACHER')) throw redirect({ to: '/assignments' });
  },
  // Opened from a class, the class comes preselected.
  validateSearch: (s: Record<string, unknown>): { course?: string; module?: string } => ({
    ...(typeof s.course === 'string' ? { course: s.course } : {}),
    ...(typeof s.module === 'string' ? { module: s.module } : {}),
  }),
  component: NewAssignmentPage,
});

function NewAssignmentPage() {
  const q = useQuery(teacherQueries.assignments());
  return (
    <>
      <PageHeader
        eyebrow={
          <Link to="/assignments">
            <BackLink>
              <ArrowLeft className="size-4" aria-hidden /> Assignments
            </BackLink>
          </Link>
        }
        title="New assignment"
        subtitle="Upload the question paper as a PDF, or type the questions"
      />
      <QueryView query={q} skeleton={<Skeleton className="h-[560px] rounded-card" />}>
        {(d) => <AssignmentForm courses={d.courses} />}
      </QueryView>
    </>
  );
}

/** Next week, 5 pm local time, in the format a datetime-local input expects. */
function defaultDue() {
  const d = new Date(Date.now() + 7 * 864e5);
  d.setHours(17, 0, 0, 0);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

type Mode = 'PDF' | 'TEXT';
type Upload =
  | { state: 'idle' }
  | { state: 'uploading'; file: File; progress: number }
  | { state: 'done'; file: File; ref: FileRef }
  | { state: 'failed'; file: File; message: string };

function AssignmentForm({ courses }: { courses: TeacherCourse[] }) {
  const navigate = useNavigate();
  const create = useCreateAssignment();
  const { course: preset, module: presetModule } = Route.useSearch();
  const [courseId, setCourseId] = useState(
    courses.find((c) => c.id === preset)?.id ?? courses[0]?.id ?? '',
  );
  const course = useMemo(() => courses.find((c) => c.id === courseId), [courses, courseId]);
  const [sectionId, setSectionId] = useState(
    course?.modules.find((m) => m.id === presetModule)?.id ?? course?.modules[0]?.id ?? '',
  );
  const [title, setTitle] = useState('');
  const [due, setDue] = useState(defaultDue);
  const [marks, setMarks] = useState('10');
  const policy = useMe().policy;
  const [attempts, setAttempts] = useState(String(policy.defaultMaxAttempts));
  const [mode, setMode] = useState<Mode>('PDF');
  const [questions, setQuestions] = useState('');
  const [note, setNote] = useState('');
  const [upload, setUpload] = useState<Upload>({ state: 'idle' });
  const [errors, setErrors] = useState<Record<string, string>>({});

  // The PDF goes up as soon as it is chosen, so publishing is instant.
  const choose = async (f: File | null) => {
    if (!f) return setUpload({ state: 'idle' });
    setUpload({ state: 'uploading', file: f, progress: 0 });
    try {
      const ref = await uploadPdf(f, 'question', (p) =>
        setUpload((u) => (u.state === 'uploading' && u.file === f ? { ...u, progress: p } : u)),
      );
      setUpload((u) =>
        u.state === 'uploading' && u.file === f ? { state: 'done', file: f, ref } : u,
      );
    } catch (e) {
      setUpload({
        state: 'failed',
        file: f,
        message: e instanceof ApiError ? e.message : "Couldn't upload. Try again.",
      });
    }
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const next: Record<string, string> = {};
    if (title.trim().length < 3) next.title = 'Give the assignment a title.';
    if (!due || Date.parse(due) <= Date.now()) next.dueAt = 'The due date must be in the future.';
    const m = Number(marks);
    if (!Number.isInteger(m) || m < 1 || m > 1000) next.maxMarks = 'Marks between 1 and 1000.';
    if (mode === 'TEXT' && !questions.trim()) next.questions = 'Type or paste the questions.';
    if (mode === 'PDF' && upload.state !== 'done')
      next.questions =
        upload.state === 'uploading'
          ? 'Wait for the PDF to finish uploading.'
          : 'Upload the question paper.';
    setErrors(next);
    if (Object.keys(next).length) return;

    try {
      await create.mutateAsync({
        courseId,
        sectionId,
        title: title.trim(),
        dueAt: new Date(due).toISOString(),
        maxMarks: m,
        maxAttempts: Number(attempts),
        questions:
          mode === 'TEXT'
            ? { kind: 'TEXT', text: questions }
            : { kind: 'PDF', fileId: (upload as { ref: FileRef }).ref.id, note },
      });
      toast.success('Assignment published', {
        description: `${course?.title ?? 'Your course'} can see it now.`,
      });
      // Opened from a module: back to that module's assignments.
      void (presetModule && sectionId === presetModule
        ? navigate({
            to: '/classes/$courseId/content/$moduleId',
            params: { courseId, moduleId: sectionId },
            search: { view: 'assignments' },
          })
        : navigate({ to: '/assignments' }));
    } catch (err) {
      if (err instanceof ApiError && err.fieldErrors.length) {
        setErrors(
          Object.fromEntries(
            err.fieldErrors.map((f) => [
              f.path.startsWith('questions') ? 'questions' : f.path,
              f.message,
            ]),
          ),
        );
      } else {
        toast.error(err instanceof ApiError ? err.message : "Couldn't publish. Try again.");
      }
    }
  };

  const uploadStatus =
    upload.state === 'uploading'
      ? `Uploading… ${Math.round(upload.progress * 100)}%`
      : upload.state === 'done'
        ? 'Uploaded. Students will see this PDF.'
        : undefined;

  return (
    <form
      onSubmit={(e) => void submit(e)}
      noValidate
      className={cn('stagger grid grid-cols-1 lg:grid-cols-12', layout.gap)}
    >
      <Card className="p-7 lg:col-span-8">
        <div className="grid gap-6">
          <FormField id="title" label="Title" error={errors.title}>
            <Input
              id="title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Stack operations"
              aria-invalid={!!errors.title || undefined}
              maxLength={160}
            />
          </FormField>

          <div className="grid gap-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className={text.label}>Questions</p>
              <Segmented
                label="How to give the questions"
                value={mode}
                onChange={(v) => {
                  setMode(v);
                  setErrors(({ questions: _, ...rest }) => rest);
                }}
                options={[
                  { value: 'PDF', label: 'Upload PDF' },
                  { value: 'TEXT', label: 'Type questions' },
                ]}
              />
            </div>
            {mode === 'PDF' ? (
              <div key="pdf" className="animate-swap w-full">
                <div className="grid gap-4">
                  <PdfPicker
                    file={upload.state === 'idle' ? null : upload.file}
                    onChange={(f) => void choose(f)}
                    progress={
                      upload.state === 'uploading'
                        ? upload.progress
                        : upload.state === 'done'
                          ? 1
                          : null
                    }
                    done={upload.state === 'done'}
                    status={uploadStatus}
                    error={upload.state === 'failed' ? upload.message : errors.questions}
                    prompt="Choose the question paper (PDF)"
                  />
                  <FormField
                    id="note"
                    label="Note for students (optional)"
                    hint="Shown above the PDF, e.g. “Answer any five.”"
                  >
                    <Textarea
                      id="note"
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      className="min-h-20"
                      maxLength={2000}
                    />
                  </FormField>
                </div>
              </div>
            ) : (
              <div key="text" className="animate-swap w-full">
                <div className="grid gap-2">
                  <Textarea
                    id="questions"
                    value={questions}
                    onChange={(e) => setQuestions(e.target.value)}
                    placeholder={
                      '1. Write a program to reverse an array.\n2. Explain the difference between a stack and a queue.'
                    }
                    className="min-h-72 text-lg leading-8"
                    aria-label="Questions"
                    aria-invalid={!!errors.questions || undefined}
                  />
                  {errors.questions ? (
                    <p role="alert" className="text-sm text-danger">
                      {errors.questions}
                    </p>
                  ) : (
                    <p className={text.meta}>
                      Numbered lines become a list. **Bold**, *italic* and `code` work too.
                    </p>
                  )}
                  {questions.trim() && (
                    <details className={cn(surface.well, 'px-4 py-3')}>
                      <summary className={cn(text.bodyStrong, 'cursor-pointer')}>
                        Preview as students see it
                      </summary>
                      <Markdown source={questions} className="mt-3" />
                    </details>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </Card>

      <div className={cn('lg:col-span-4', layout.stack)}>
        <Card className="grid gap-5 p-6">
          <FormField id="course" label="Course">
            <select
              id="course"
              className={field}
              value={courseId}
              onChange={(e) => {
                setCourseId(e.target.value);
                setSectionId(courses.find((c) => c.id === e.target.value)?.modules[0]?.id ?? '');
              }}
            >
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code} · {c.title}
                </option>
              ))}
            </select>
          </FormField>
          <FormField id="module" label="Module" error={errors.sectionId}>
            <select
              id="module"
              className={field}
              value={sectionId}
              onChange={(e) => setSectionId(e.target.value)}
            >
              {course?.modules.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.title}
                </option>
              ))}
            </select>
          </FormField>
          <FormField id="due" label="Due" error={errors.dueAt}>
            <Input
              id="due"
              type="datetime-local"
              value={due}
              onChange={(e) => setDue(e.target.value)}
              aria-invalid={!!errors.dueAt || undefined}
            />
          </FormField>
          <div className="grid grid-cols-2 gap-4">
            <FormField id="marks" label="Marks" error={errors.maxMarks}>
              <Input
                id="marks"
                type="number"
                inputMode="numeric"
                min={1}
                max={1000}
                value={marks}
                onChange={(e) => setMarks(e.target.value)}
                aria-invalid={!!errors.maxMarks || undefined}
              />
            </FormField>
            <FormField id="attempts" label="Attempts">
              <select
                id="attempts"
                className={field}
                value={attempts}
                onChange={(e) => setAttempts(e.target.value)}
              >
                {[1, 2, 3].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </FormField>
          </div>
        </Card>
        <div className="flex gap-3">
          <Button asChild variant="outline" className="flex-1">
            <Link to="/assignments">Cancel</Link>
          </Button>
          <Button type="submit" className="flex-1" loading={create.isPending}>
            <Send aria-hidden /> Publish
          </Button>
        </div>
        <p className={text.meta}>Students in the course are notified as soon as you publish.</p>
      </div>
    </form>
  );
}
