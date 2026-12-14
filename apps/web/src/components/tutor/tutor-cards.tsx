import type { TutorCard } from '@ailab/contracts';
import { Check, ChevronDown, Lightbulb, RotateCcw, X } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { StatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { PathLink } from '@/components/ui/path-link';
import { ProgressBar } from '@/components/ui/progress-bar';
import { surface, text } from '@/design/system';
import { cn } from '@/lib/utils';

/** Rich answers under a tutor message, in the same card language as the rest of the app. */
export function TutorCardView({ card, onNavigate }: { card: TutorCard; onNavigate?: () => void }) {
  switch (card.type) {
    case 'stat':
      return (
        <Frame>
          <p className={text.meta}>{card.label}</p>
          <p className="mt-1 flex items-baseline gap-2">
            <span className="text-5xl font-semibold tabular">{card.value}</span>
            {card.caption && (
              <span
                className={cn(
                  'rounded-full px-2 py-0.5 text-xs font-semibold',
                  card.tone === 'good' ? 'bg-success-soft text-success' : 'bg-shell text-ink-muted',
                )}
              >
                {card.caption}
              </span>
            )}
          </p>
        </Frame>
      );
    case 'list':
      return (
        <Frame title={card.title} flush>
          <ul>
            {card.items.map((it, i) => {
              const row = (
                <>
                  <span className="min-w-0 flex-1">
                    <span className={cn(text.bodyStrong, 'block truncate')}>{it.title}</span>
                    <span className={cn(text.meta, 'block truncate')}>{it.meta}</span>
                  </span>
                  {it.badge && <StatusBadge status={it.badge} className="shrink-0" />}
                </>
              );
              return (
                <li key={i}>
                  {it.link ? (
                    <PathLink
                      to={it.link}
                      onClick={onNavigate}
                      className={cn(surface.row, 'flex items-center gap-3 px-3 py-2.5')}
                    >
                      {row}
                    </PathLink>
                  ) : (
                    <div className="flex items-center gap-3 px-3 py-2.5">{row}</div>
                  )}
                </li>
              );
            })}
          </ul>
        </Frame>
      );
    case 'bars':
      return (
        <Frame title={card.title}>
          <ul className="space-y-3">
            {card.items.map((b) => {
              const low = card.threshold != null && b.value < card.threshold;
              return (
                <li
                  key={b.label}
                  className="grid grid-cols-[64px_minmax(0,1fr)_44px] items-center gap-3"
                >
                  <span className="text-sm font-medium">{b.label}</span>
                  <span className="relative">
                    <ProgressBar
                      value={b.value}
                      className="h-2.5"
                      fill={low ? 'bg-danger' : 'bg-orb'}
                      label={`${b.label} ${b.value}%`}
                    />
                    {card.threshold != null && (
                      <span
                        className="absolute -top-1 bottom-[-4px] w-0.5 rounded-full bg-ink/60"
                        style={{ left: `${card.threshold}%` }}
                        aria-hidden
                      />
                    )}
                  </span>
                  <span
                    className={cn('text-right text-sm font-semibold tabular', low && 'text-danger')}
                  >
                    {b.value}%
                  </span>
                </li>
              );
            })}
          </ul>
        </Frame>
      );
    case 'steps':
      return (
        <Frame title={card.title}>
          <ol className="space-y-2">
            {card.items.map((s, i) => (
              <li key={i} className="flex gap-3">
                <span className="grid size-6 shrink-0 place-items-center rounded-full bg-orb-soft text-xs font-semibold text-orb-deep">
                  {i + 1}
                </span>
                <span className={cn(text.body, 'pt-0.5')}>{s}</span>
              </li>
            ))}
          </ol>
        </Frame>
      );
    case 'viva':
      return <Viva card={card} />;
    case 'quiz':
      return <Quiz card={card} />;
  }
}

function Frame({
  title,
  flush,
  children,
}: {
  title?: string;
  flush?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="tutor-word rounded-tile border border-line-soft bg-surface">
      {title && <p className={cn(text.overline, 'px-4 pt-3.5')}>{title}</p>}
      <div className={flush ? 'p-1.5' : 'p-4 pt-3'}>{children}</div>
    </div>
  );
}

function Viva({ card }: { card: Extract<TutorCard, { type: 'viva' }> }) {
  const [shown, setShown] = useState<number[]>([]);
  const [known, setKnown] = useState<number[]>([]);
  const flip = (list: number[], i: number) =>
    list.includes(i) ? list.filter((x) => x !== i) : [...list, i];
  return (
    <Frame title={`Viva · ${card.questions.length} questions`}>
      <div className="mb-3 flex items-center gap-3">
        <ProgressBar
          value={(known.length / card.questions.length) * 100}
          fill="bg-orb"
          className="flex-1"
          label="Questions you knew"
        />
        <span className="text-sm font-semibold tabular">
          {known.length}/{card.questions.length}
        </span>
      </div>
      <ol className="space-y-2">
        {card.questions.map((v, i) => {
          const open = shown.includes(i);
          return (
            <li
              key={i}
              className={cn('rounded-tile bg-shell/50 transition-colors', open && 'bg-shell')}
            >
              <button
                type="button"
                aria-expanded={open}
                onClick={() => setShown((s) => flip(s, i))}
                className="flex w-full items-start gap-3 p-3 text-left"
              >
                <span className="grid size-6 shrink-0 place-items-center rounded-full bg-orb-soft text-xs font-semibold text-orb-deep">
                  {i + 1}
                </span>
                <span className="flex-1 pt-0.5 text-md font-medium">{v.q}</span>
                <ChevronDown
                  className={cn(
                    'mt-1 size-4 shrink-0 text-ink-muted transition-transform',
                    open && 'rotate-180',
                  )}
                  aria-hidden
                />
              </button>
              {open && (
                <div className="animate-pop-in px-3 pb-3 pl-12">
                  <p className="text-md leading-6">{v.a}</p>
                  <Button
                    size="sm"
                    variant={known.includes(i) ? 'soft' : 'outline'}
                    aria-pressed={known.includes(i)}
                    className="mt-2"
                    onClick={() => setKnown((s) => flip(s, i))}
                  >
                    <Check aria-hidden /> {known.includes(i) ? 'Knew it' : 'I knew this'}
                  </Button>
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </Frame>
  );
}

function Quiz({ card }: { card: Extract<TutorCard, { type: 'quiz' }> }) {
  const total = card.questions.length;
  const [step, setStep] = useState(0);
  const [picked, setPicked] = useState<(number | null)[]>(() => card.questions.map(() => null));
  const score = picked.filter((p, i) => p === card.questions[i]!.answer).length;

  if (step >= total) {
    return (
      <Frame title="Quiz finished">
        <p className="text-5xl font-semibold tabular">
          {score}/{total}
        </p>
        <p className={cn(text.caption, 'mt-1')}>
          {score / total >= 0.7
            ? "You're ready for the viva."
            : 'Worth another look at the theory.'}{' '}
          Practice only, not graded.
        </p>
        <Button
          size="sm"
          variant="outline"
          className="mt-3"
          onClick={() => {
            setPicked(card.questions.map(() => null));
            setStep(0);
          }}
        >
          <RotateCcw aria-hidden /> Try again
        </Button>
      </Frame>
    );
  }

  const q = card.questions[step]!;
  const answer = picked[step];
  const answered = answer != null;
  return (
    <Frame title={`Question ${step + 1} of ${total}`}>
      <p className="text-lg font-semibold leading-6">{q.q}</p>
      <div className="mt-3 grid gap-2" role="radiogroup" aria-label="Answers">
        {q.options.map((o, i) => {
          const right = answered && i === q.answer;
          const wrong = answered && i === answer && i !== q.answer;
          return (
            <button
              key={i}
              type="button"
              role="radio"
              aria-checked={answer === i}
              disabled={answered}
              onClick={() => setPicked((p) => p.map((x, j) => (j === step ? i : x)))}
              className={cn(
                'flex items-center gap-3 rounded-tile border px-3 py-2.5 text-left text-md transition-colors duration-[var(--dur-micro)]',
                !answered && 'border-line-soft hover:border-orb hover:bg-orb-soft',
                answered && !right && !wrong && 'border-line-soft opacity-50',
                right && 'border-success bg-success-soft',
                wrong && 'border-danger bg-danger-soft',
              )}
            >
              <span
                className={cn(
                  'grid size-6 shrink-0 place-items-center rounded-full text-xs font-semibold',
                  right
                    ? 'bg-success text-primary-foreground'
                    : wrong
                      ? 'bg-danger text-primary-foreground'
                      : 'bg-shell',
                )}
              >
                {right ? (
                  <Check className="size-3.5" aria-hidden />
                ) : wrong ? (
                  <X className="size-3.5" aria-hidden />
                ) : (
                  String.fromCharCode(65 + i)
                )}
              </span>
              {o}
            </button>
          );
        })}
      </div>
      {answered && (
        <div className="animate-pop-in mt-3 flex gap-2 rounded-tile bg-orb-soft p-3 text-md">
          <Lightbulb className="mt-0.5 size-4 shrink-0 text-orb-deep" aria-hidden />
          {q.why}
        </div>
      )}
      <div className="mt-3 flex justify-end">
        <Button size="sm" disabled={!answered} onClick={() => setStep((s) => s + 1)}>
          {step + 1 === total ? 'See my score' : 'Next'}
        </Button>
      </div>
    </Frame>
  );
}
