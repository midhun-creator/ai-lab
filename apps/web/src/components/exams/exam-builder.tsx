import {
  type ExamDraft,
  type ExamQuestionInput,
  type ExamQuestionType,
  EXAM_QUESTION_TYPES,
  QUESTION_TYPE_LABEL,
  type TeacherExam,
} from '@ailab/contracts';
import { ArrowDown, ArrowUp, Copy, Plus, Trash2, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { actionError } from '@/components/review/review-parts';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { FormField } from '@/components/ui/form-field';
import { Input, Textarea } from '@/components/ui/input';
import { Segmented } from '@/components/ui/segmented';
import { Switch } from '@/components/ui/switch';
import { toast } from '@/components/ui/toast';
import { field, layout, surface, text } from '@/design/system';
import { ApiError } from '@/lib/api';
import { cn } from '@/lib/utils';
import { fromLocalInput, marksLabel, toLocalInput } from './exam-meta';

/** One question while it is being written (strings for inputs, a local key for React). */
interface QDraft {
  key: string;
  type: ExamQuestionType;
  prompt: string;
  options: string[];
  correct: number[];
  truth: boolean | null;
  value: string;
  tolerance: string;
  accepted: string;
  marks: string;
  language: string;
}

let seq = 0;
const newKey = () => `q${++seq}`;

const blank = (type: ExamQuestionType): QDraft => ({
  key: newKey(),
  type,
  prompt: '',
  options: type === 'SINGLE' || type === 'MULTIPLE' ? ['', '', '', ''] : [],
  correct: [],
  truth: null,
  value: '',
  tolerance: '0',
  accepted: '',
  marks: type === 'CODE' ? '5' : type === 'SHORT' ? '2' : '1',
  language: type === 'CODE' ? 'Python' : '',
});

function fromExam(q: TeacherExam['questions'][number]): QDraft {
  const a = q.answer;
  return {
    key: newKey(),
    type: q.type,
    prompt: q.prompt,
    options: q.options.length ? q.options : [],
    correct: a && 'choice' in a ? [a.choice] : a && 'choices' in a ? a.choices : [],
    truth: a && 'value' in a && typeof a.value === 'boolean' ? a.value : null,
    value: a && 'value' in a && typeof a.value === 'number' ? String(a.value) : '',
    tolerance: a && 'tolerance' in a ? String(a.tolerance) : '0',
    accepted: a && 'accepted' in a ? a.accepted.join('\n') : '',
    marks: String(q.marks),
    language: q.language ?? '',
  };
}

function toInput(q: QDraft): ExamQuestionInput {
  const base = { type: q.type, prompt: q.prompt, marks: Number(q.marks) || 0 };
  switch (q.type) {
    case 'SINGLE':
      return {
        ...base,
        options: q.options,
        answer: q.correct.length ? { choice: q.correct[0]! } : null,
      };
    case 'MULTIPLE':
      return {
        ...base,
        options: q.options,
        answer: q.correct.length ? { choices: q.correct } : null,
      };
    case 'TRUE_FALSE':
      return { ...base, answer: q.truth === null ? null : { value: q.truth } };
    case 'NUMERIC':
      return {
        ...base,
        answer:
          q.value.trim() === ''
            ? null
            : { value: Number(q.value), tolerance: Number(q.tolerance) || 0 },
      };
    case 'SHORT': {
      const accepted = q.accepted
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean);
      return { ...base, answer: accepted.length ? { accepted } : null };
    }
    case 'CODE':
      return { ...base, language: q.language.trim() || null };
  }
}

/** Defaults for a new exam: opens in an hour, a 2-hour window, 60 minutes to write. */
function defaults(): ExamDraft {
  const start = new Date(Date.now() + 3600_000);
  start.setMinutes(0, 0, 0);
  return {
    title: '',
    instructions: '',
    opensAt: start.toISOString(),
    closesAt: new Date(start.getTime() + 2 * 3600_000).toISOString(),
    durationMinutes: 60,
    maxViolations: 3,
    violationAction: 'AUTO_SUBMIT',
    shuffleQuestions: true,
    shuffleOptions: true,
    marksComponent: null,
    questions: [],
  };
}

/**
 * Write or change an exam: details, proctoring rules and the questions with their answer key.
 * Saving keeps it as it is (draft or published); publishing is a separate, deliberate step.
 */
export function ExamBuilder({
  exam,
  components,
  saving,
  onSave,
}: {
  exam?: TeacherExam;
  components: TeacherExam['components'];
  saving: boolean;
  onSave: (draft: ExamDraft) => Promise<unknown>;
}) {
  const start = exam ?? defaults();
  const [title, setTitle] = useState(start.title);
  const [instructions, setInstructions] = useState(start.instructions ?? '');
  const [opensAt, setOpensAt] = useState(toLocalInput(start.opensAt));
  const [closesAt, setClosesAt] = useState(toLocalInput(start.closesAt));
  const [duration, setDuration] = useState(String(start.durationMinutes));
  const [maxViolations, setMaxViolations] = useState(String(start.maxViolations ?? 3));
  const [action, setAction] = useState(start.violationAction ?? 'AUTO_SUBMIT');
  const [shuffleQuestions, setShuffleQuestions] = useState(start.shuffleQuestions ?? true);
  const [shuffleOptions, setShuffleOptions] = useState(start.shuffleOptions ?? true);
  const [component, setComponent] = useState(start.marksComponent ?? '');
  const [questions, setQuestions] = useState<QDraft[]>(() =>
    exam ? exam.questions.map(fromExam) : [blank('SINGLE')],
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const total = useMemo(
    () => questions.reduce((t, q) => t + (Number(q.marks) || 0), 0),
    [questions],
  );

  const patch = (key: string, p: Partial<QDraft>) =>
    setQuestions((qs) => qs.map((q) => (q.key === key ? { ...q, ...p } : q)));
  const move = (i: number, d: -1 | 1) =>
    setQuestions((qs) => {
      const next = [...qs];
      const [q] = next.splice(i, 1);
      next.splice(i + d, 0, q!);
      return next;
    });

  const draft = (): ExamDraft => ({
    title,
    instructions,
    opensAt: fromLocalInput(opensAt),
    closesAt: fromLocalInput(closesAt),
    durationMinutes: Number(duration) || 0,
    maxViolations: Number(maxViolations) || 1,
    violationAction: action,
    shuffleQuestions,
    shuffleOptions,
    marksComponent: component || null,
    questions: questions.map(toInput),
  });

  const save = async () => {
    setErrors({});
    try {
      await onSave(draft());
    } catch (err) {
      if (err instanceof ApiError && err.fieldErrors.length) {
        setErrors(Object.fromEntries(err.fieldErrors.map((f) => [f.path, f.message])));
        toast.error('Some fields need attention', { description: err.fieldErrors[0]!.message });
      } else toast.error(actionError(err));
    }
  };
  const err = (path: string) => errors[path];
  const qErr = (i: number) =>
    Object.entries(errors)
      .filter(([p]) => p === `questions.${i}` || p.startsWith(`questions.${i}.`))
      .map(([, m]) => m);

  const span = Date.parse(fromLocalInput(closesAt)) - Date.parse(fromLocalInput(opensAt));
  const longer = Number(duration) * 60_000 > span;

  return (
    <form
      className={layout.stack}
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <Card className={cn(layout.pad, 'grid gap-4')}>
        <h2 className={text.heading}>Details</h2>
        <FormField id="exam-title" label="Title" error={err('title')}>
          <Input
            id="exam-title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Internal test 1"
          />
        </FormField>
        <FormField
          id="exam-instructions"
          label="Instructions"
          hint="Shown on the start screen, above the rules."
        >
          <Textarea
            id="exam-instructions"
            rows={3}
            value={instructions}
            onChange={(e) => setInstructions(e.target.value)}
          />
        </FormField>
        <div className="grid gap-4 sm:grid-cols-3">
          <FormField id="exam-opens" label="Opens" error={err('opensAt')}>
            <Input
              id="exam-opens"
              type="datetime-local"
              value={opensAt}
              onChange={(e) => setOpensAt(e.target.value)}
            />
          </FormField>
          <FormField id="exam-closes" label="Closes" error={err('closesAt')}>
            <Input
              id="exam-closes"
              type="datetime-local"
              value={closesAt}
              onChange={(e) => setClosesAt(e.target.value)}
            />
          </FormField>
          <FormField
            id="exam-duration"
            label="Minutes to write"
            error={err('durationMinutes')}
            hint={longer ? 'Longer than the window: late starters get less time.' : undefined}
          >
            <Input
              id="exam-duration"
              type="number"
              min={5}
              max={480}
              value={duration}
              onChange={(e) => setDuration(e.target.value)}
            />
          </FormField>
        </div>
        <FormField
          id="exam-component"
          label="Marks column"
          hint="When you release results, each score is scaled into this column."
          error={err('marksComponent')}
        >
          <select
            id="exam-component"
            className={field}
            value={component}
            onChange={(e) => setComponent(e.target.value)}
          >
            <option value="">Don't add to marks</option>
            {components.map((c) => (
              <option key={c.key} value={c.key}>
                {c.label} (out of {c.max})
              </option>
            ))}
          </select>
        </FormField>
      </Card>

      <Card className={cn(layout.pad, 'grid gap-4')}>
        <div>
          <h2 className={text.heading}>Exam security</h2>
          <p className={text.caption}>
            Leaving the exam, switching tabs, leaving full screen and pasting count as violations.
            Copying and right-clicking are blocked and logged.
          </p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField id="exam-max" label="Violation limit" error={err('maxViolations')}>
            <Input
              id="exam-max"
              type="number"
              min={1}
              max={20}
              value={maxViolations}
              onChange={(e) => setMaxViolations(e.target.value)}
            />
          </FormField>
          <div className="grid gap-2">
            <span className={text.label}>At the limit</span>
            <Segmented
              label="At the limit"
              value={action}
              onChange={setAction}
              options={[
                { value: 'AUTO_SUBMIT', label: 'Submit automatically' },
                { value: 'WARN', label: 'Warn only' },
              ]}
            />
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <label
            className={cn(surface.wellRow, 'flex items-center justify-between gap-3 px-4 py-3')}
          >
            <span className={text.body}>Shuffle questions for each student</span>
            <Switch checked={shuffleQuestions} onCheckedChange={setShuffleQuestions} />
          </label>
          <label
            className={cn(surface.wellRow, 'flex items-center justify-between gap-3 px-4 py-3')}
          >
            <span className={text.body}>Shuffle answer choices</span>
            <Switch checked={shuffleOptions} onCheckedChange={setShuffleOptions} />
          </label>
        </div>
      </Card>

      {questions.map((q, i) => (
        <QuestionCard
          key={q.key}
          q={q}
          index={i}
          count={questions.length}
          errors={qErr(i)}
          onChange={(p) => patch(q.key, p)}
          onMove={(d) => move(i, d)}
          onCopy={() =>
            setQuestions((qs) => [
              ...qs.slice(0, i + 1),
              { ...q, key: newKey() },
              ...qs.slice(i + 1),
            ])
          }
          onRemove={() => setQuestions((qs) => qs.filter((x) => x.key !== q.key))}
        />
      ))}
      {err('questions') && <p className="text-md text-danger">{err('questions')}</p>}

      <div className="flex justify-center">
        <AddQuestion onAdd={(t) => setQuestions((qs) => [...qs, blank(t)])} />
      </div>

      <div className="animate-swap sticky bottom-4 z-20 w-full">
        <div
          className={cn(
            surface.floatBar,
            'flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between',
          )}
        >
          <p className={text.bodyStrong} role="status">
            {questions.length} question{questions.length === 1 ? '' : 's'} · {marksLabel(total)}
          </p>
          <Button type="submit" disabled={saving}>
            {saving ? 'Saving…' : exam ? 'Save changes' : 'Save draft'}
          </Button>
        </div>
      </div>
    </form>
  );
}

function AddQuestion({ onAdd }: { onAdd: (t: ExamQuestionType) => void }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="outline">
          <Plus aria-hidden /> Add question
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="center">
        {EXAM_QUESTION_TYPES.map((t) => (
          <DropdownMenuItem key={t} onSelect={() => onAdd(t)}>
            {QUESTION_TYPE_LABEL[t]}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function QuestionCard({
  q,
  index,
  count,
  errors,
  onChange,
  onMove,
  onCopy,
  onRemove,
}: {
  q: QDraft;
  index: number;
  count: number;
  errors: string[];
  onChange: (p: Partial<QDraft>) => void;
  onMove: (d: -1 | 1) => void;
  onCopy: () => void;
  onRemove: () => void;
}) {
  const id = `q-${q.key}`;
  const choice = q.type === 'SINGLE' || q.type === 'MULTIPLE';
  const setType = (type: ExamQuestionType) => {
    const fresh = blank(type);
    onChange({
      type,
      options: choice && (type === 'SINGLE' || type === 'MULTIPLE') ? q.options : fresh.options,
      correct: type === 'SINGLE' ? q.correct.slice(0, 1) : type === 'MULTIPLE' ? q.correct : [],
      language: fresh.language,
    });
  };
  const toggleCorrect = (i: number) =>
    onChange({
      correct:
        q.type === 'SINGLE'
          ? [i]
          : q.correct.includes(i)
            ? q.correct.filter((c) => c !== i)
            : [...q.correct, i].sort(),
    });
  const removeOption = (i: number) =>
    onChange({
      options: q.options.filter((_, k) => k !== i),
      correct: q.correct.filter((c) => c !== i).map((c) => (c > i ? c - 1 : c)),
    });

  return (
    <Card className={cn(layout.pad, 'grid gap-4')} aria-labelledby={`${id}-n`}>
      <div className="flex flex-wrap items-center gap-3">
        <span id={`${id}-n`} className={cn(text.rowTitle, 'mr-auto')}>
          Question {index + 1}
        </span>
        <select
          aria-label="Question type"
          className={cn(field, 'h-9 w-auto')}
          value={q.type}
          onChange={(e) => setType(e.target.value as ExamQuestionType)}
        >
          {EXAM_QUESTION_TYPES.map((t) => (
            <option key={t} value={t}>
              {QUESTION_TYPE_LABEL[t]}
            </option>
          ))}
        </select>
        <label className="flex items-center gap-2">
          <span className={text.label}>Marks</span>
          <Input
            type="number"
            min={0.5}
            step={0.5}
            className="h-9 w-20"
            value={q.marks}
            onChange={(e) => onChange({ marks: e.target.value })}
          />
        </label>
        <div className="flex gap-1">
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label="Move up"
            disabled={index === 0}
            onClick={() => onMove(-1)}
          >
            <ArrowUp aria-hidden />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label="Move down"
            disabled={index === count - 1}
            onClick={() => onMove(1)}
          >
            <ArrowDown aria-hidden />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label="Duplicate"
            onClick={onCopy}
          >
            <Copy aria-hidden />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label="Remove question"
            onClick={onRemove}
          >
            <Trash2 aria-hidden />
          </Button>
        </div>
      </div>

      <Textarea
        aria-label={`Question ${index + 1}`}
        rows={q.type === 'CODE' ? 4 : 2}
        value={q.prompt}
        onChange={(e) => onChange({ prompt: e.target.value })}
        placeholder="Write the question"
      />

      {choice && (
        <fieldset className="grid gap-2">
          <legend className={cn(text.label, 'mb-2')}>
            Choices · mark the correct {q.type === 'SINGLE' ? 'one' : 'ones'}
          </legend>
          {q.options.map((o, i) => (
            <div key={i} className="flex items-center gap-3">
              <input
                type={q.type === 'SINGLE' ? 'radio' : 'checkbox'}
                name={`${id}-correct`}
                className="size-4 shrink-0 accent-accent"
                checked={q.correct.includes(i)}
                onChange={() => toggleCorrect(i)}
                aria-label={`Choice ${i + 1} is correct`}
              />
              <Input
                value={o}
                onChange={(e) =>
                  onChange({ options: q.options.map((x, k) => (k === i ? e.target.value : x)) })
                }
                placeholder={`Choice ${i + 1}`}
              />
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={`Remove choice ${i + 1}`}
                disabled={q.options.length <= 2}
                onClick={() => removeOption(i)}
              >
                <X aria-hidden />
              </Button>
            </div>
          ))}
          {q.options.length < 10 && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="justify-self-start"
              onClick={() => onChange({ options: [...q.options, ''] })}
            >
              <Plus aria-hidden /> Choice
            </Button>
          )}
        </fieldset>
      )}

      {q.type === 'TRUE_FALSE' && (
        <div className="grid gap-2">
          <span className={text.label}>Correct answer</span>
          <Segmented
            label="Correct answer"
            value={(q.truth === null ? '' : String(q.truth)) as 'true' | 'false'}
            onChange={(v) => onChange({ truth: v === 'true' })}
            options={[
              { value: 'true', label: 'True' },
              { value: 'false', label: 'False' },
            ]}
          />
        </div>
      )}

      {q.type === 'NUMERIC' && (
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField id={`${id}-value`} label="Correct value">
            <Input
              id={`${id}-value`}
              type="number"
              step="any"
              value={q.value}
              onChange={(e) => onChange({ value: e.target.value })}
            />
          </FormField>
          <FormField id={`${id}-tol`} label="Accept within ±">
            <Input
              id={`${id}-tol`}
              type="number"
              step="any"
              min={0}
              value={q.tolerance}
              onChange={(e) => onChange({ tolerance: e.target.value })}
            />
          </FormField>
        </div>
      )}

      {q.type === 'SHORT' && (
        <FormField
          id={`${id}-accepted`}
          label="Accepted answers (optional, one per line)"
          hint="A match gets full marks automatically; anything else waits for you."
        >
          <Textarea
            id={`${id}-accepted`}
            rows={2}
            value={q.accepted}
            onChange={(e) => onChange({ accepted: e.target.value })}
          />
        </FormField>
      )}

      {q.type === 'CODE' && (
        <FormField id={`${id}-lang`} label="Language" hint="Students type their code; you mark it.">
          <Input
            id={`${id}-lang`}
            value={q.language}
            onChange={(e) => onChange({ language: e.target.value })}
          />
        </FormField>
      )}

      {errors.length > 0 && (
        <ul className="grid gap-1 text-md text-danger">
          {[...new Set(errors)].map((m) => (
            <li key={m}>{m}</li>
          ))}
        </ul>
      )}
    </Card>
  );
}
