import type { CreateExperimentRequest, TeacherExperiment } from '@ailab/contracts';
import { useNavigate } from '@tanstack/react-router';
import { EyeOff, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from '@/components/ui/toast';
import { CodeEditor } from '@/components/learning/code-editor';
import { actionError } from '@/components/review/review-parts';
import { toLocalInput } from '@/components/teaching/assignment-dialog';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { FormField } from '@/components/ui/form-field';
import { Input, Textarea } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { field, layout, text } from '@/design/system';
import { ApiError } from '@/lib/api';
import { useCreateExperiment, useUpdateExperiment } from '@/lib/teacher';
import { cn } from '@/lib/utils';
import { useMe } from '@/lib/auth-context';

type Lang = NonNullable<CreateExperimentRequest['language']>;
const LANGS: { value: Lang; label: string }[] = [
  { value: 'python', label: 'Python' },
  { value: 'c', label: 'C' },
  { value: 'cpp', label: 'C++' },
  { value: 'java', label: 'Java' },
  { value: 'javascript', label: 'JavaScript' },
];

interface Case {
  key: number;
  input: string;
  expectedOutput: string;
  hidden: boolean;
}

function defaultDue() {
  const d = new Date(Date.now() + 7 * 864e5);
  d.setHours(23, 59, 0, 0);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** An experiment: what to build, how it's checked (visible and hidden tests), when it's due. */
export function ExperimentForm({
  courseId,
  modules,
  editing,
  moduleId,
}: {
  courseId: string;
  modules: { id: string; title: string }[];
  /** Opened from a module: start in it, and go back to it when done. */
  moduleId?: string;
  /** Given, the form edits this experiment instead of adding one. */
  editing?: TeacherExperiment;
}) {
  const navigate = useNavigate();
  const create = useCreateExperiment(courseId);
  const save = useUpdateExperiment(editing?.id ?? '');
  const pending = create.isPending || save.isPending;
  const [sectionId, setSectionId] = useState(
    editing?.sectionId ?? modules.find((m) => m.id === moduleId)?.id ?? modules.at(-1)?.id ?? '',
  );
  const [title, setTitle] = useState(editing?.title ?? '');
  const [aim, setAim] = useState(editing?.aim ?? '');
  const [theory, setTheory] = useState(editing?.theory ?? '');
  const [algorithm, setAlgorithm] = useState(editing?.algorithm ?? '');
  const defaultLanguage = useMe().policy.experimentLanguage;
  const [language, setLanguage] = useState<Lang>((editing?.language as Lang) ?? defaultLanguage);
  const [starterCode, setStarterCode] = useState(editing?.starterCode ?? '');
  const [expectedOutput, setExpectedOutput] = useState(editing?.expectedOutput ?? '');
  const [due, setDue] = useState(() => (editing ? toLocalInput(editing.dueAt) : defaultDue()));
  const [maxMarks, setMaxMarks] = useState(String(editing?.maxMarks ?? 10));
  const [publish, setPublish] = useState(true);
  const [cases, setCases] = useState<Case[]>(
    editing?.testCases.length
      ? editing.testCases.map((t, i) => ({ key: i + 1, ...t }))
      : [{ key: 1, input: '', expectedOutput: '', hidden: false }],
  );
  const [viva, setViva] = useState<Viva[]>(
    (editing?.viva ?? []).map((v, i) => ({ key: i + 1, ...v })),
  );
  const [quiz, setQuiz] = useState<Quiz[]>(
    (editing?.quiz ?? []).map((v, i) => ({ key: i + 1, ...v })),
  );
  const [errors, setErrors] = useState<Record<string, string>>({});

  const update = (key: number, patch: Partial<Case>) =>
    setCases((cs) => cs.map((c) => (c.key === key ? { ...c, ...patch } : c)));

  const submit = () => {
    const e: Record<string, string> = {};
    if (!sectionId) e.sectionId = 'Add a module first.';
    if (!title.trim()) e.title = 'Give it a title.';
    if (!aim.trim()) e.aim = 'Add the aim.';
    const marks = Number(maxMarks);
    if (!Number.isInteger(marks) || marks < 1 || marks > 100)
      e.maxMarks = 'Whole marks from 1 to 100.';
    const dueAt = new Date(due);
    const dueChanged = !editing || toLocalInput(editing.dueAt) !== due;
    if (Number.isNaN(dueAt.getTime()) || (dueChanged && dueAt <= new Date()))
      e.dueAt = 'Pick a date in the future.';
    if (!cases.some((c) => c.expectedOutput.trim()))
      e.testCases = 'Add at least one test with its expected output.';
    if (viva.some((v) => !v.q.trim() || !v.a.trim()))
      e.viva = 'Each viva question needs its answer (or remove it).';
    if (quiz.some((x) => !x.q.trim() || x.options.some((o) => !o.trim())))
      e.quiz = 'Fill in every quiz question and option (or remove it).';
    setErrors(e);
    if (Object.keys(e).length) return;
    const fields = {
      sectionId,
      title,
      aim,
      theory,
      algorithm,
      language,
      starterCode,
      expectedOutput,
      // An unchanged deadline goes back exactly as it was, even if it has passed.
      dueAt: dueChanged ? dueAt.toISOString() : editing!.dueAt,
      maxMarks: marks,
      testCases: cases
        .filter((c) => c.expectedOutput.trim())
        .map(({ input, expectedOutput: out, hidden }) => ({
          input,
          expectedOutput: out,
          hidden,
        })),
      viva: viva.map(({ q, a }) => ({ q, a })),
      quiz: quiz.map(({ q, options, answer, why }) => ({ q, options, answer, why })),
    };
    const onError = (err: unknown) => {
      if (err instanceof ApiError && err.fieldErrors.length)
        setErrors(
          Object.fromEntries(err.fieldErrors.map((f) => [f.path.split('.')[0]!, f.message])),
        );
      toast.error(actionError(err));
    };
    const back = () =>
      void (moduleId
        ? navigate({
            to: '/classes/$courseId/content/$moduleId',
            params: { courseId, moduleId },
            search: { view: 'experiments' },
          })
        : navigate({ to: '/classes/$courseId/lab', params: { courseId } }));
    if (editing) {
      save.mutate(fields, {
        onSuccess: () => {
          toast.success(
            dueChanged
              ? `Experiment ${editing.number} saved. Students were told about the new date.`
              : `Experiment ${editing.number} saved`,
          );
          back();
        },
        onError,
      });
      return;
    }
    create.mutate(
      { ...fields, publish },
      {
        onSuccess: (r) => {
          toast.success(`Experiment ${r.number} ${publish ? 'published' : 'saved as a draft'}`);
          back();
        },
        onError,
      },
    );
  };

  return (
    <form
      className={cn('grid grid-cols-1 items-start xl:grid-cols-12', layout.gap)}
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      noValidate
    >
      <div className={cn('xl:col-span-8', layout.stack)}>
        <Card>
          <CardHeader>
            <CardTitle>The experiment</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-5">
            <FormField id="exp-title" label="Title" error={errors.title}>
              <Input
                id="exp-title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                aria-invalid={!!errors.title}
                placeholder="e.g. Stack using an array"
              />
            </FormField>
            <FormField id="exp-aim" label="Aim" error={errors.aim}>
              <Textarea
                id="exp-aim"
                rows={3}
                value={aim}
                onChange={(e) => setAim(e.target.value)}
                aria-invalid={!!errors.aim}
              />
            </FormField>
            <FormField id="exp-theory" label="Theory (optional)" hint="Markdown is fine.">
              <Textarea
                id="exp-theory"
                rows={5}
                value={theory}
                onChange={(e) => setTheory(e.target.value)}
              />
            </FormField>
            <FormField id="exp-algorithm" label="Algorithm (optional)">
              <Textarea
                id="exp-algorithm"
                rows={5}
                value={algorithm}
                onChange={(e) => setAlgorithm(e.target.value)}
              />
            </FormField>
            <FormField id="exp-output" label="Expected output shown to students (optional)">
              <Textarea
                id="exp-output"
                rows={3}
                value={expectedOutput}
                onChange={(e) => setExpectedOutput(e.target.value)}
                className="font-mono text-md"
              />
            </FormField>
            <div className="grid gap-2">
              <span className={text.label}>Starter code (optional)</span>
              <CodeEditor value={starterCode} onChange={setStarterCode} label="Starter code" />
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader
            className="items-center"
            action={
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setCases((cs) => [
                      ...cs,
                      {
                        key: Math.max(...cs.map((c) => c.key)) + 1,
                        input: '',
                        expectedOutput: '',
                        hidden: false,
                      },
                    ])
                  }
                  disabled={cases.length >= 30}
                >
                  <Plus aria-hidden /> Add test
                </Button>
              </>
            }
          >
            <CardTitle>Test cases</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4">
            <p className={text.caption}>
              Students see visible tests and their results. Hidden tests are run but never shown, so
              code can't be written to the answers.
            </p>
            {errors.testCases && (
              <p role="alert" className="text-sm text-danger">
                {errors.testCases}
              </p>
            )}
            {cases.map((c, i) => (
              <div key={c.key} className="rounded-tile border border-line-soft p-4">
                <div className="mb-3 flex items-center justify-between gap-3">
                  <p className={text.bodyStrong}>
                    Test {i + 1}
                    {c.hidden && (
                      <span className={cn(text.meta, 'ml-2 inline-flex items-center gap-1')}>
                        <EyeOff className="size-3.5" aria-hidden /> hidden
                      </span>
                    )}
                  </p>
                  <span className="flex items-center gap-3">
                    <label className="flex items-center gap-2 text-md">
                      Hidden
                      <Switch
                        checked={c.hidden}
                        onCheckedChange={(v) => update(c.key, { hidden: v })}
                        aria-label={`Test ${i + 1} hidden`}
                      />
                    </label>
                    {cases.length > 1 && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Remove test ${i + 1}`}
                        onClick={() => setCases((cs) => cs.filter((x) => x.key !== c.key))}
                      >
                        <Trash2 aria-hidden />
                      </Button>
                    )}
                  </span>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <FormField id={`in-${c.key}`} label="Input">
                    <Textarea
                      id={`in-${c.key}`}
                      rows={3}
                      value={c.input}
                      onChange={(e) => update(c.key, { input: e.target.value })}
                      className="font-mono text-md"
                    />
                  </FormField>
                  <FormField id={`out-${c.key}`} label="Expected output">
                    <Textarea
                      id={`out-${c.key}`}
                      rows={3}
                      value={c.expectedOutput}
                      onChange={(e) => update(c.key, { expectedOutput: e.target.value })}
                      className="font-mono text-md"
                    />
                  </FormField>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
        <VivaCard items={viva} setItems={setViva} error={errors.viva} />
        <QuizCard items={quiz} setItems={setQuiz} error={errors.quiz} />
      </div>
      <div className={cn('xl:sticky xl:top-4 xl:col-span-4', layout.stack)}>
        <Card className="grid gap-5 p-6">
          <FormField id="exp-module" label="Module" error={errors.sectionId}>
            <select
              id="exp-module"
              className={field}
              value={sectionId}
              onChange={(e) => setSectionId(e.target.value)}
            >
              {modules.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.title}
                </option>
              ))}
            </select>
          </FormField>
          <FormField id="exp-lang" label="Language">
            <select
              id="exp-lang"
              className={field}
              value={language}
              onChange={(e) => setLanguage(e.target.value as Lang)}
            >
              {LANGS.map((l) => (
                <option key={l.value} value={l.value}>
                  {l.label}
                </option>
              ))}
            </select>
          </FormField>
          <FormField id="exp-due" label="Due" error={errors.dueAt}>
            <Input
              id="exp-due"
              type="datetime-local"
              value={due}
              onChange={(e) => setDue(e.target.value)}
              aria-invalid={!!errors.dueAt}
            />
          </FormField>
          <FormField id="exp-marks" label="Marks" error={errors.maxMarks}>
            <Input
              id="exp-marks"
              type="number"
              min={1}
              max={100}
              value={maxMarks}
              onChange={(e) => setMaxMarks(e.target.value)}
              aria-invalid={!!errors.maxMarks}
              className="w-32"
            />
          </FormField>
          {editing ? (
            editing.submitted > 0 && (
              <p className={text.meta}>
                {editing.submitted} {editing.submitted === 1 ? 'student has' : 'students have'}{' '}
                started. Changed tests apply to their next run.
              </p>
            )
          ) : (
            <label className="flex items-center justify-between gap-3">
              <span>
                <span className={cn(text.body, 'block')}>Publish now</span>
                <span className={text.meta}>The class is told straight away.</span>
              </span>
              <Switch checked={publish} onCheckedChange={setPublish} aria-label="Publish now" />
            </label>
          )}
          <Button type="submit" disabled={pending}>
            {pending
              ? 'Saving…'
              : editing
                ? 'Save changes'
                : publish
                  ? 'Publish experiment'
                  : 'Save draft'}
          </Button>
        </Card>
      </div>
    </form>
  );
}

interface Viva {
  key: number;
  q: string;
  a: string;
}
interface Quiz {
  key: number;
  q: string;
  options: string[];
  answer: number;
  why: string;
}

const nextKey = (xs: { key: number }[]) => Math.max(0, ...xs.map((x) => x.key)) + 1;

/** Viva questions with model answers: the AI tutor drills students on them. */
function VivaCard({
  items,
  setItems,
  error,
}: {
  items: Viva[];
  setItems: (f: (xs: Viva[]) => Viva[]) => void;
  error?: string;
}) {
  const patch = (key: number, p: Partial<Viva>) =>
    setItems((xs) => xs.map((x) => (x.key === key ? { ...x, ...p } : x)));
  return (
    <Card>
      <CardHeader
        className="items-center"
        action={
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={items.length >= 30}
            onClick={() => setItems((xs) => [...xs, { key: nextKey(xs), q: '', a: '' }])}
          >
            <Plus aria-hidden /> Add question
          </Button>
        }
      >
        <CardTitle>Viva questions (optional)</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-4">
        <p className={text.caption}>
          The AI tutor asks students these to prepare for the viva, and checks their answers against
          yours.
        </p>
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
        {items.map((v, i) => (
          <div key={v.key} className="grid gap-3 rounded-tile border border-line-soft p-4">
            <div className="flex items-center justify-between gap-3">
              <p className={text.bodyStrong}>Question {i + 1}</p>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={`Remove viva question ${i + 1}`}
                onClick={() => setItems((xs) => xs.filter((x) => x.key !== v.key))}
              >
                <Trash2 aria-hidden />
              </Button>
            </div>
            <FormField id={`viva-q-${v.key}`} label="Question">
              <Input
                id={`viva-q-${v.key}`}
                value={v.q}
                onChange={(e) => patch(v.key, { q: e.target.value })}
              />
            </FormField>
            <FormField id={`viva-a-${v.key}`} label="Answer">
              <Textarea
                id={`viva-a-${v.key}`}
                rows={2}
                value={v.a}
                onChange={(e) => patch(v.key, { a: e.target.value })}
              />
            </FormField>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

/** Multiple-choice practice in the AI tutor. Never graded. */
function QuizCard({
  items,
  setItems,
  error,
}: {
  items: Quiz[];
  setItems: (f: (xs: Quiz[]) => Quiz[]) => void;
  error?: string;
}) {
  const patch = (key: number, p: Partial<Quiz>) =>
    setItems((xs) => xs.map((x) => (x.key === key ? { ...x, ...p } : x)));
  return (
    <Card>
      <CardHeader
        className="items-center"
        action={
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={items.length >= 30}
            onClick={() =>
              setItems((xs) => [
                ...xs,
                { key: nextKey(xs), q: '', options: ['', '', '', ''], answer: 0, why: '' },
              ])
            }
          >
            <Plus aria-hidden /> Add question
          </Button>
        }
      >
        <CardTitle>Practice quiz (optional)</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-4">
        <p className={text.caption}>
          Students take it in the AI tutor to check themselves. Mark the right option; the
          explanation shows after they answer.
        </p>
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
        {items.map((x, i) => (
          <fieldset key={x.key} className="grid gap-3 rounded-tile border border-line-soft p-4">
            <div className="flex items-center justify-between gap-3">
              <legend className={text.bodyStrong}>Question {i + 1}</legend>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={`Remove quiz question ${i + 1}`}
                onClick={() => setItems((xs) => xs.filter((y) => y.key !== x.key))}
              >
                <Trash2 aria-hidden />
              </Button>
            </div>
            <FormField id={`quiz-q-${x.key}`} label="Question">
              <Input
                id={`quiz-q-${x.key}`}
                value={x.q}
                onChange={(e) => patch(x.key, { q: e.target.value })}
              />
            </FormField>
            <div className="grid gap-2" role="radiogroup" aria-label="Options; pick the right one">
              <span className={text.label}>Options · pick the right one</span>
              {x.options.map((o, oi) => (
                <div key={oi} className="flex items-center gap-3">
                  <input
                    type="radio"
                    name={`quiz-answer-${x.key}`}
                    className="size-4 accent-accent"
                    checked={x.answer === oi}
                    onChange={() => patch(x.key, { answer: oi })}
                    aria-label={`Option ${oi + 1} is correct`}
                  />
                  <Input
                    value={o}
                    aria-label={`Option ${oi + 1}`}
                    onChange={(e) =>
                      patch(x.key, {
                        options: x.options.map((y, yi) => (yi === oi ? e.target.value : y)),
                      })
                    }
                  />
                  {x.options.length > 2 && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Remove option ${oi + 1}`}
                      onClick={() =>
                        patch(x.key, {
                          options: x.options.filter((_, yi) => yi !== oi),
                          answer: x.answer === oi ? 0 : x.answer > oi ? x.answer - 1 : x.answer,
                        })
                      }
                    >
                      <Trash2 aria-hidden />
                    </Button>
                  )}
                </div>
              ))}
              {x.options.length < 6 && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="justify-self-start"
                  onClick={() => patch(x.key, { options: [...x.options, ''] })}
                >
                  <Plus aria-hidden /> Option
                </Button>
              )}
            </div>
            <FormField id={`quiz-why-${x.key}`} label="Why it's right (optional)">
              <Textarea
                id={`quiz-why-${x.key}`}
                rows={2}
                value={x.why}
                onChange={(e) => patch(x.key, { why: e.target.value })}
              />
            </FormField>
          </fieldset>
        ))}
      </CardContent>
    </Card>
  );
}
