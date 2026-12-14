import {
  type ForgotPasswordRequest,
  ForgotPasswordRequestSchema,
  type ForgotPasswordResponse,
  type NewPasswordForm,
  NewPasswordSchema,
  PASSWORD_MIN,
  RESET_CODE_LENGTH,
} from '@ailab/contracts';
import { zodResolver } from '@hookform/resolvers/zod';
import { createFileRoute, Link, redirect } from '@tanstack/react-router';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CircleCheck,
  Eye,
  EyeOff,
  MailCheck,
  RotateCw,
  TriangleAlert,
} from 'lucide-react';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { AuthLayout } from '@/components/auth/auth-layout';
import { OtpInput, type OtpPhase } from '@/components/auth/otp-input';
import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { IconTile } from '@/components/ui/icon-tile';
import { Input } from '@/components/ui/input';
import { text } from '@/design/system';
import { ApiError } from '@/lib/api';
import { passwordReset } from '@/lib/password-reset';
import { cn } from '@/lib/utils';

export const Route = createFileRoute('/forgot-password')({
  beforeLoad: ({ context }) => {
    if (context.auth?.state.status === 'authenticated') throw redirect({ to: '/' });
  },
  component: ForgotPasswordPage,
});

/**
 * Each step only exists once the one before it succeeded, and the reset ticket lives in memory
 * only: reloading the page, or opening it directly, always starts again at the e-mail step.
 */
type Step =
  | { name: 'email'; email?: string; notice?: string }
  | { name: 'code'; email: string; resendAt: number; expiresAt: number }
  | { name: 'password'; resetToken: string }
  | { name: 'done' };

const STEPS = ['Email', 'Code', 'New password'] as const;

function ForgotPasswordPage() {
  const [step, setStep] = useState<Step>({ name: 'email' });

  const codeStep = (email: string, res: ForgotPasswordResponse): Step => {
    const now = Date.now();
    return {
      name: 'code',
      email,
      resendAt: now + res.resendAfterSec * 1000,
      expiresAt: now + res.expiresInSec * 1000,
    };
  };

  return (
    <AuthLayout footer="Never share your verification code with anyone, including staff.">
      {step.name !== 'done' && (
        <StepDots current={step.name === 'email' ? 0 : step.name === 'code' ? 1 : 2} />
      )}
      {/* Keyed so each step enters with the page's build-in. */}
      <div key={step.name} className="stagger">
        {step.name === 'email' && (
          <EmailStep
            initialEmail={step.email}
            notice={step.notice}
            onSent={(email, res) => setStep(codeStep(email, res))}
          />
        )}
        {step.name === 'code' && (
          <CodeStep
            {...step}
            onResent={(res) => setStep(codeStep(step.email, res))}
            onVerified={(resetToken) => setStep({ name: 'password', resetToken })}
            onChangeEmail={() => setStep({ name: 'email', email: step.email })}
          />
        )}
        {step.name === 'password' && (
          <PasswordStep
            resetToken={step.resetToken}
            onDone={() => setStep({ name: 'done' })}
            onExpired={(notice) => setStep({ name: 'email', notice })}
          />
        )}
        {step.name === 'done' && <DoneStep />}
      </div>
    </AuthLayout>
  );
}

/* ───────────────────────── Step 1: e-mail ───────────────────────── */

function EmailStep({
  initialEmail,
  notice,
  onSent,
}: {
  initialEmail?: string;
  notice?: string;
  onSent: (email: string, res: ForgotPasswordResponse) => void;
}) {
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<ForgotPasswordRequest>({
    resolver: zodResolver(ForgotPasswordRequestSchema),
    defaultValues: { email: initialEmail ?? '' },
  });

  const onSubmit = handleSubmit(async ({ email }) => {
    setFormError(null);
    try {
      onSent(email, await passwordReset.requestCode(email));
    } catch (e) {
      const fe = e instanceof ApiError ? e.fieldErrors.find((f) => f.path === 'email') : undefined;
      if (fe) setError('email', { message: fe.message });
      else setFormError(messageOf(e));
    }
  });

  return (
    <>
      <Heading
        title="Forgot your password?"
        subtitle="Enter the email address on your account and we'll send you a 6-digit code to reset it."
      />
      <form onSubmit={onSubmit} noValidate className="mt-9 grid gap-5">
        {notice && <Banner tone="info">{notice}</Banner>}
        {formError && <Banner>{formError}</Banner>}
        <FormField id="email" label="Email address" error={errors.email?.message}>
          <Input
            id="email"
            type="email"
            inputMode="email"
            autoComplete="email"
            autoCapitalize="none"
            spellCheck={false}
            autoFocus
            placeholder="name@college.edu"
            className="h-12"
            aria-invalid={!!errors.email}
            aria-describedby={errors.email ? 'email-error' : undefined}
            {...register('email')}
          />
        </FormField>
        <PrimaryButton loading={isSubmitting}>Send code</PrimaryButton>
      </form>
      <BackToSignIn />
    </>
  );
}

/* ───────────────────────── Step 2: code ───────────────────────── */

function CodeStep({
  email,
  resendAt,
  expiresAt,
  onResent,
  onVerified,
  onChangeEmail,
}: {
  email: string;
  resendAt: number;
  expiresAt: number;
  onResent: (res: ForgotPasswordResponse) => void;
  onVerified: (resetToken: string) => void;
  onChangeEmail: () => void;
}) {
  const now = useNow(1000);
  const inputRef = useRef<HTMLInputElement>(null);
  const busy = useRef(false);
  const [code, setCode] = useState('');
  const [error, setError] = useState<{ kind: string; message: string } | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // The boxes' choreography follows the real request: verifying → verified | rejected → idle.
  const [phase, setPhase] = useState<OtpPhase>('idle');
  const resetToken = useRef<string | null>(null);
  const clearOnSettle = useRef(false);
  const [resending, setResending] = useState(false);
  // Bumped to put the cursor back in the boxes; an effect does it once they are enabled again.
  const [refocus, setRefocus] = useState(0);
  useEffect(() => {
    if (refocus) inputRef.current?.focus();
  }, [refocus]);

  const expired = now >= expiresAt;
  // A locked or expired code can't be used again: only a new code helps.
  const dead = error?.kind === 'locked' || error?.kind === 'expired' || expired;
  const resendIn = Math.max(0, Math.ceil((resendAt - now) / 1000));

  const verify = async (value: string) => {
    if (busy.current || dead) return;
    if (value.length !== RESET_CODE_LENGTH) {
      setError({ kind: 'format', message: `Enter all ${RESET_CODE_LENGTH} digits.` });
      setRefocus((n) => n + 1);
      return;
    }
    // Stays set until the boxes have settled, so nothing can be submitted twice meanwhile.
    busy.current = true;
    setPhase('verifying');
    setError(null);
    setFormError(null);
    try {
      const res = await passwordReset.verifyCode(email, value);
      resetToken.current = res.resetToken;
      setPhase('verified');
    } catch (e) {
      const fe = e instanceof ApiError ? e.fieldErrors.find((f) => f.path === 'code') : undefined;
      if (fe) setError({ kind: fe.code, message: fe.message });
      else setFormError(messageOf(e));
      clearOnSettle.current = fe?.code === 'incorrect';
      setPhase('rejected');
    }
  };

  const onSettled = (done: 'verified' | 'rejected') => {
    if (done === 'verified' && resetToken.current) {
      onVerified(resetToken.current);
      return;
    }
    busy.current = false;
    setPhase('idle');
    if (clearOnSettle.current) setCode('');
    setRefocus((n) => n + 1);
  };
  const working = phase !== 'idle';
  // While the code is checked, everything but the boxes steps back.
  const recede = cn(
    'transition-opacity duration-[var(--dur-element)] ease-[var(--ease-out)]',
    working && 'opacity-0',
  );

  const resend = async () => {
    if (resending || resendIn > 0) return;
    setResending(true);
    setFormError(null);
    setNotice(null);
    try {
      const res = await passwordReset.requestCode(email);
      setCode('');
      setError(null);
      setNotice(`We sent a new code to ${email}. Only the newest code works.`);
      onResent(res);
      setRefocus((n) => n + 1);
    } catch (e) {
      setFormError(messageOf(e));
    } finally {
      setResending(false);
    }
  };

  const shownError = error?.message ?? (expired ? 'This code has expired. Send a new code.' : null);

  return (
    <>
      {phase === 'verified' ? (
        <Heading swap title="Code verified" subtitle="Next, choose a new password." />
      ) : (
        <Heading
          title="Check your email"
          subtitle={
            <>
              If an account uses <span className="font-medium text-ink">{email}</span>, we've sent a
              6-digit code to it.
            </>
          }
        />
      )}
      <p role="status" className="sr-only">
        {phase === 'verifying'
          ? 'Checking the code…'
          : phase === 'verified'
            ? 'Code verified.'
            : ''}
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void verify(code);
        }}
        noValidate
        className="mt-9 grid gap-5"
      >
        {formError && <Banner>{formError}</Banner>}
        {notice && !formError && <Banner tone="info">{notice}</Banner>}
        <div className="grid gap-2">
          <div className={cn('flex items-center justify-between', recede)}>
            <label htmlFor="code" className={text.label}>
              Verification code
            </label>
            {!dead && (
              <span className={cn(text.meta, 'tabular')} aria-live="off">
                Expires in {clock(expiresAt - now)}
              </span>
            )}
          </div>
          <OtpInput
            ref={inputRef}
            id="code"
            value={code}
            onChange={(v) => {
              setCode(v);
              if (error?.kind === 'incorrect' || error?.kind === 'format') setError(null);
            }}
            onComplete={(v) => void verify(v)}
            disabled={dead}
            invalid={!!shownError}
            describedBy={shownError ? 'code-error' : undefined}
            autoFocus
            phase={phase}
            onSettled={onSettled}
          />
          {shownError && (
            <p id="code-error" role="alert" className="text-sm text-danger">
              {shownError}
            </p>
          )}
        </div>

        {dead ? (
          <PrimaryButton type="button" loading={resending} disabled={resendIn > 0} onClick={resend}>
            {resendIn > 0 ? `Send a new code in ${clock(resendIn * 1000)}` : 'Send a new code'}
          </PrimaryButton>
        ) : (
          <PrimaryButton loading={phase === 'verifying'} disabled={working} solid={working}>
            {phase === 'verified' ? (
              <span key="ok" className="animate-swap">
                Verified
              </span>
            ) : (
              'Verify code'
            )}
          </PrimaryButton>
        )}

        {!dead && (
          <p className={cn(text.caption, 'text-center', recede)}>
            Didn't get it? Check your spam folder, or{' '}
            {resendIn > 0 ? (
              <span className="tabular">resend in {clock(resendIn * 1000)}</span>
            ) : (
              <button
                type="button"
                onClick={resend}
                disabled={resending}
                className="inline-flex items-center gap-1 font-medium text-ink underline-offset-4 hover:underline disabled:opacity-50"
              >
                {resending && <RotateCw className="size-3.5 animate-spin" aria-hidden />}
                resend the code
              </button>
            )}
            .
          </p>
        )}
      </form>
      <p className="mt-6 text-center">
        <button type="button" onClick={onChangeEmail} className={linkClass}>
          Use a different email
        </button>
      </p>
    </>
  );
}

/* ───────────────────────── Step 3: new password ───────────────────────── */

function PasswordStep({
  resetToken,
  onDone,
  onExpired,
}: {
  resetToken: string;
  onDone: () => void;
  onExpired: (notice: string) => void;
}) {
  const [show, setShow] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<NewPasswordForm>({
    resolver: zodResolver(NewPasswordSchema),
    mode: 'onTouched',
    defaultValues: { newPassword: '', confirmPassword: '' },
  });
  const pw = watch('newPassword');
  const rules = [
    { ok: pw.length >= PASSWORD_MIN, label: `At least ${PASSWORD_MIN} characters` },
    { ok: /[A-Za-z]/.test(pw), label: 'A letter' },
    { ok: /\d/.test(pw), label: 'A number' },
  ];

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      await passwordReset.reset({ resetToken, ...values });
      onDone();
    } catch (e) {
      if (e instanceof ApiError) {
        const expired = e.fieldErrors.find((f) => f.path === 'resetToken');
        if (expired) return onExpired(expired.message);
        let shown = false;
        for (const fe of e.fieldErrors) {
          if (fe.path === 'newPassword' || fe.path === 'confirmPassword') {
            setError(fe.path, { message: fe.message }, { shouldFocus: !shown });
            shown = true;
          }
        }
        if (shown) return;
      }
      setFormError(messageOf(e));
    }
  });

  const toggle = (
    <button
      type="button"
      onClick={() => setShow((s) => !s)}
      className="absolute inset-y-0 right-0 grid w-12 place-items-center rounded-r-input text-ink-muted transition-colors hover:text-ink"
      aria-label={show ? 'Hide passwords' : 'Show passwords'}
      aria-pressed={show}
    >
      {show ? <EyeOff className="size-[18px]" /> : <Eye className="size-[18px]" />}
    </button>
  );

  return (
    <>
      <Heading
        title="Set a new password"
        subtitle="Choose a password you don't use anywhere else."
      />
      <form onSubmit={onSubmit} noValidate className="mt-9 grid gap-5">
        {formError && <Banner>{formError}</Banner>}
        <FormField id="newPassword" label="New password" error={errors.newPassword?.message}>
          <div className="relative">
            <Input
              id="newPassword"
              type={show ? 'text' : 'password'}
              autoComplete="new-password"
              autoFocus
              className="h-12 pr-12"
              aria-invalid={!!errors.newPassword}
              aria-describedby={errors.newPassword ? 'newPassword-error' : 'password-rules'}
              {...register('newPassword')}
            />
            {toggle}
          </div>
        </FormField>
        <ul id="password-rules" className="-mt-2 grid gap-1.5" aria-label="Password requirements">
          {rules.map((r) => (
            <li
              key={r.label}
              className={cn(
                'flex items-center gap-2 text-sm transition-colors duration-[var(--dur-micro)]',
                r.ok ? 'text-accent' : 'text-ink-muted',
              )}
            >
              <span
                className={cn(
                  'grid size-4 place-items-center rounded-full transition-colors duration-[var(--dur-micro)]',
                  r.ok ? 'bg-accent text-primary-foreground' : 'bg-line',
                )}
              >
                {r.ok && <Check className="size-3" strokeWidth={3} aria-hidden />}
              </span>
              {r.label}
              <span className="sr-only">{r.ok ? '(done)' : '(not yet)'}</span>
            </li>
          ))}
        </ul>
        <FormField
          id="confirmPassword"
          label="Confirm new password"
          error={errors.confirmPassword?.message}
        >
          <Input
            id="confirmPassword"
            type={show ? 'text' : 'password'}
            autoComplete="new-password"
            className="h-12"
            aria-invalid={!!errors.confirmPassword}
            aria-describedby={errors.confirmPassword ? 'confirmPassword-error' : undefined}
            {...register('confirmPassword')}
          />
        </FormField>
        <PrimaryButton loading={isSubmitting}>Reset password</PrimaryButton>
      </form>
    </>
  );
}

/* ───────────────────────── Step 4: done ───────────────────────── */

function DoneStep() {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  return (
    <div className="text-center">
      <IconTile icon={CircleCheck} size="lg" className="mx-auto animate-pop-in" />
      <h1 ref={heading} tabIndex={-1} className={cn(text.hero, 'mt-6 outline-none')}>
        Password updated
      </h1>
      <p className={cn(text.subtitle, 'mt-3')}>
        You can now sign in with your new password. For your safety, every device that was signed in
        has been signed out.
      </p>
      <Button
        asChild
        size="lg"
        className="group mt-9 h-14 w-full justify-between pl-7 pr-2 text-base"
      >
        <Link to="/login" replace>
          Back to sign in
          <ArrowCircle />
        </Link>
      </Button>
    </div>
  );
}

/* ───────────────────────── shared bits ───────────────────────── */

const linkClass =
  'inline-flex items-center gap-1.5 rounded-full text-md font-medium text-ink-muted underline-offset-4 transition-colors hover:text-ink hover:underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent';

function Heading({
  title,
  subtitle,
  swap,
}: {
  title: string;
  subtitle: ReactNode;
  /** The heading replaced another in place: rise in instead of appearing. */
  swap?: boolean;
}) {
  return (
    <div className="text-center">
      <h1 className={text.hero}>
        <span key={title} className={swap ? 'animate-swap' : undefined}>
          {title}
        </span>
      </h1>
      <p className={cn(text.subtitle, 'mt-3 text-pretty', swap && 'animate-enter')}>{subtitle}</p>
    </div>
  );
}

function StepDots({ current }: { current: number }) {
  return (
    <ol
      className="mb-8 flex items-center justify-center gap-2"
      aria-label={`Step ${current + 1} of ${STEPS.length}: ${STEPS[current]}`}
    >
      {STEPS.map((label, i) => (
        <li
          key={label}
          aria-hidden
          className={cn(
            'h-1.5 rounded-full transition-[width,background-color] duration-[var(--dur-element)]',
            i === current
              ? 'w-8 bg-accent'
              : i < current
                ? 'w-1.5 bg-accent'
                : 'w-1.5 bg-line-strong',
          )}
        />
      ))}
    </ol>
  );
}

function PrimaryButton({
  children,
  loading,
  type = 'submit',
  disabled,
  solid,
  onClick,
}: {
  children: ReactNode;
  loading?: boolean;
  /** Disabled because it is working (not because it is unavailable): keep the colour. */
  solid?: boolean;
  type?: 'submit' | 'button';
  disabled?: boolean;
  onClick?: () => void;
}) {
  return (
    <Button
      type={type}
      size="lg"
      loading={loading}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        'group mt-2 h-14 w-full justify-between pl-7 pr-2 text-base',
        // In flight, the button keeps its colour: it is working, not unavailable.
        (loading || solid) && 'disabled:bg-primary disabled:text-primary-foreground',
      )}
    >
      {children}
      {!loading && <ArrowCircle />}
    </Button>
  );
}

function ArrowCircle() {
  return (
    <span className="grid size-10 place-items-center rounded-full bg-primary-foreground/10 transition-transform duration-[var(--dur-element)] group-hover:translate-x-0.5">
      <ArrowRight aria-hidden />
    </span>
  );
}

function Banner({ children, tone = 'danger' }: { children: ReactNode; tone?: 'danger' | 'info' }) {
  const Icon = tone === 'danger' ? TriangleAlert : MailCheck;
  return (
    <div
      role={tone === 'danger' ? 'alert' : 'status'}
      className={cn(
        'animate-pop-in flex gap-2.5 rounded-tile px-4 py-3 text-md',
        tone === 'danger' ? 'bg-danger-soft text-danger' : 'bg-accent-soft text-accent-deep',
      )}
    >
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden />
      <span>{children}</span>
    </div>
  );
}

function BackToSignIn() {
  return (
    <p className="mt-6 text-center">
      <Link to="/login" className={linkClass}>
        <ArrowLeft className="size-4" aria-hidden />
        Back to sign in
      </Link>
    </p>
  );
}

function messageOf(e: unknown) {
  return e instanceof ApiError ? e.message : 'Something went wrong. Please try again.';
}

/** m:ss for countdowns. */
function clock(ms: number) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function useNow(interval: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), interval);
    return () => clearInterval(t);
  }, [interval]);
  return now;
}
