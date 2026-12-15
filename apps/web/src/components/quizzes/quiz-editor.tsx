import type { QuizQuestionInput, QuizRequest, TeacherQuiz } from '@ailab/contracts';
import { ArrowDown, ArrowUp, CircleCheck, Lock, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FormField } from '@/components/ui/form-field';
import { Input, Textarea } from '@/components/ui/input';
import { Segmented } from '@/components/ui/segmented';
import { toast } from '@/components/ui/toast';
import { layout, text } from '@/design/system';
import { ApiError } from '@/lib/api';
import { cn } from '@/lib/utils';

type Q = QuizQuestionInput;

const blankChoice = (): Q => ({
  type: 'CHOICE',
  prompt: '',
  options: ['', ''],
  correctOption: 0,
  marks: 1,
});
const blankShort = (): Q => ({ type: 'SHORT', prompt: '', marks: 2 });

/** `datetime-local` value from an ISO time, in the browser's zone. */
const toLocal = (iso: string | null | undefined) => {
  if (!iso) return '';
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60e3).toISOString().slice(0, 16);
};

export function quizToRequest(q: TeacherQuiz): QuizRequest {
  return {
    title: q.title,
    instructions: q.instructions,
    closesAt: q.closesAt,
    questions: q.questionList.map((x) =>
      x.type === 'CHOICE'
        ? {
            type: 'CHOICE',
            prompt: x.prompt,
            options: x.options,
            correctOption: x.correctOption ?? 0,
            marks: x.marks,
          }
        : { type: 'SHORT', prompt: x.prompt, marks: x.marks },
    ),
  };
}

/**
 * Write or change a quiz. Multiple-choice questions carry the right option and are marked
 * by the server; short answers are marked by a teacher. Once students have started, only
 * the title, instructions and closing time can change (`locked`).
 */
export function QuizEditor({
  initial,
  locked = false,
  saving,
  submitLabel,
  onSave,
}: {
  initial?: QuizRequest;
  locked?: boolean;
  saving: boolean;
  submitLabel: string;
  onSave: (q: QuizRequest) => Promise<unknown>;
}) {
  const [title, setTitle] = useState(initial?.title ?? '');
  const [instructions, setInstructions] = useState(initial?.instructions ?? '');
  const [closesAt, setClosesAt] = useState(toLocal(initial?.closesAt));
  const [questions, setQuestions] = useState<Q[]>(initial?.questions ?? [blankChoice()]);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const total = questions.reduce((t, q) => t + (Number(q.marks) || 0), 0);
  const set = (i: number, q: Q) => setQuestions((qs) => qs.map((x, j) => (j === i ? q : x)));
  const move = (i: number, by: number) =>
    setQuestions((qs) => {
      const next = [...qs];
      const [q] = next.splice(i, 1);
      next.splice(i + by, 0, q!);
      return next;
    });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErrors({});
    try {
      await onSave({
        title,
        instructions,
        closesAt: closesAt ? new Date(closesAt).toISOString() : null,
        questions,
      });
    } catch (err) {
      if (err instanceof ApiError && err.fieldErrors.length) {
        setErrors(Object.fromEntries(err.fieldErrors.map((f) => [f.path, f.message])));
        toast.error('Some fields need attention', { description: err.fieldErrors[0]!.message });
      } else {
        toast.error(err instanceof ApiError ? err.message : "Couldn't save the quiz. Try again.");
      }
    }
  }

  const err = (path: string) => errors[path];
  return (
    <form onSubmit={submit} className={layout.stack} noValidate>
      <Card className={cn(layout.pad, 'grid gap-5')}>
        <FormField id="quiz-title" label="Title" error={err('title')}>
          <Input
            id="quiz-title"
            value={title}
            maxLength={160}
            onChange={(e) => setTitle(e.target.value)}
            aria-invalid={!!err('title')}
            placeholder="e.g. Loops and conditions"
          />
        </FormField>
        <FormField
          id="quiz-instructions"
          label="Instructions"
          hint="Optional. Shown above the questions."
          error={err('instructions')}
        >
          <Textarea
            id="quiz-instructions"
            value={instructions}
            maxLength={5000}
            onChange={(e) => setInstructions(e.target.value)}
          />
        </FormField>
        <FormField
          id="quiz-closes"
          label="Closes"
          hint="Optional. After this, students can no longer answer."
          error={err('closesAt')}
        >
          <Input
            id="quiz-closes"
            type="datetime-local"
            value={closesAt}
            onChange={(e) => setClosesAt(e.target.value)}
            aria-invalid={!!err('closesAt')}
            className="sm:max-w-xs"
          />
        </FormField>
      </Card>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className={text.heading}>
          Questions{' '}
          <span className={cn(text.caption, 'tabular')}>
            · {questions.length} · {total} marks
          </span>
        </h2>
        {locked && (
          <Badge tone="neutral">
            <Lock aria-hidden /> Students have started: questions are locked
          </Badge>
        )}
      </div>
      {err('questions') && (
        <p role="alert" className="text-sm text-danger">
          {err('questions')}
        </p>
      )}

      {questions.map((q, i) => (
        <QuestionCard
          key={i}
          q={q}
          i={i}
          count={questions.length}
          locked={locked}
          error={(f) => err(`questions.${i}${f ? `.${f}` : ''}`)}
          onChange={(nq) => set(i, nq)}
          onMove={(by) => move(i, by)}
          onRemove={() => setQuestions((qs) => qs.filter((_, j) => j !== i))}
        />
      ))}

      {!locked && (
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setQuestions((qs) => [...qs, blankChoice()])}
          >
            <Plus aria-hidden /> Multiple choice
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setQuestions((qs) => [...qs, blankShort()])}
          >
            <Plus aria-hidden /> Short answer
          </Button>
        </div>
      )}

      <div className="flex justify-end">
        <Button type="submit" disabled={saving}>
          {saving ? 'Saving…' : submitLabel}
        </Button>
      </div>
    </form>
  );
}

function QuestionCard({
  q,
  i,
  count,
  locked,
  error,
  onChange,
  onMove,
  onRemove,
}: {
  q: Q;
  i: number;
  count: number;
  locked: boolean;
  error: (field?: string) => string | undefined;
  onChange: (q: Q) => void;
  onMove: (by: number) => void;
  onRemove: () => void;
}) {
  const id = `q${i}`;
  return (
    <Card className={cn(layout.pad, 'grid gap-4')}>
      <div className="flex flex-wrap items-center gap-3">
        <span className={cn(text.bodyStrong, 'tabular')}>Question {i + 1}</span>
        <Segmented
          label={`Question ${i + 1} type`}
          value={q.type}
          onChange={(t) =>
            !locked &&
            onChange(
              t === 'CHOICE'
                ? { ...blankChoice(), prompt: q.prompt, marks: q.marks }
                : { ...blankShort(), prompt: q.prompt, marks: q.marks },
            )
          }
          options={[
            { value: 'CHOICE', label: 'Multiple choice', disabled: locked },
            { value: 'SHORT', label: 'Short answer', disabled: locked },
          ]}
        />
        <span className="ml-auto flex gap-1">
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label="Move up"
            disabled={locked || i === 0}
            onClick={() => onMove(-1)}
          >
            <ArrowUp aria-hidden />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label="Move down"
            disabled={locked || i === count - 1}
            onClick={() => onMove(1)}
          >
            <ArrowDown aria-hidden />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={`Remove question ${i + 1}`}
            disabled={locked}
            onClick={onRemove}
          >
            <Trash2 aria-hidden />
          </Button>
        </span>
      </div>
      <FormField id={`${id}-prompt`} label="Question" error={error('prompt')}>
        <Textarea
          id={`${id}-prompt`}
          value={q.prompt}
          disabled={locked}
          className="min-h-20"
          onChange={(e) => onChange({ ...q, prompt: e.target.value })}
          aria-invalid={!!error('prompt')}
        />
      </FormField>
      {q.type === 'CHOICE' && (
        <fieldset className="grid gap-2">
          <legend className={cn(text.label, 'mb-2')}>Options · select the right answer</legend>
          {q.options.map((o, k) => (
            <div key={k} className="flex items-center gap-2">
              <input
                type="radio"
                name={`${id}-correct`}
                checked={q.correctOption === k}
                disabled={locked}
                onChange={() => onChange({ ...q, correctOption: k })}
                aria-label={`Option ${k + 1} is right`}
                className="size-4 accent-accent"
              />
              <Input
                value={o}
                disabled={locked}
                aria-label={`Option ${k + 1}`}
                aria-invalid={!!error(`options.${k}`)}
                onChange={(e) =>
                  onChange({
                    ...q,
                    options: q.options.map((x, j) => (j === k ? e.target.value : x)),
                  })
                }
              />
              {q.correctOption === k && (
                <CircleCheck className="size-5 shrink-0 text-success" aria-label="Right answer" />
              )}
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={`Remove option ${k + 1}`}
                disabled={locked || q.options.length <= 2}
                onClick={() =>
                  onChange({
                    ...q,
                    options: q.options.filter((_, j) => j !== k),
                    correctOption:
                      q.correctOption === k
                        ? 0
                        : q.correctOption > k
                          ? q.correctOption - 1
                          : q.correctOption,
                  })
                }
              >
                <Trash2 aria-hidden />
              </Button>
            </div>
          ))}
          {(error('options') ||
            error('correctOption') ||
            q.options.some((_, k) => error(`options.${k}`))) && (
            <p role="alert" className="text-sm text-danger">
              {error('options') ??
                error('correctOption') ??
                q.options.map((_, k) => error(`options.${k}`)).find(Boolean)}
            </p>
          )}
          {!locked && q.options.length < 8 && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="justify-self-start"
              onClick={() => onChange({ ...q, options: [...q.options, ''] })}
            >
              <Plus aria-hidden /> Add option
            </Button>
          )}
        </fieldset>
      )}
      {q.type === 'SHORT' && (
        <p className={text.meta}>Students write a short answer; you mark it with feedback.</p>
      )}
      <FormField id={`${id}-marks`} label="Marks" error={error('marks')}>
        <Input
          id={`${id}-marks`}
          type="number"
          min={0.5}
          max={100}
          step={0.5}
          value={Number.isFinite(q.marks) ? q.marks : ''}
          disabled={locked}
          className="w-28"
          aria-invalid={!!error('marks')}
          onChange={(e) =>
            onChange({ ...q, marks: e.target.value === '' ? NaN : Number(e.target.value) })
          }
        />
      </FormField>
    </Card>
  );
}
