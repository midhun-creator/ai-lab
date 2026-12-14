import { surface, text } from '@/design/system';
import { cn } from '@/lib/utils';
import { ErrorCode, type LoginRequest, LoginRequestSchema } from '@ailab/contracts';
import { zodResolver } from '@hookform/resolvers/zod';
import { createFileRoute, Link, redirect, useNavigate } from '@tanstack/react-router';
import { ArrowRight, Check, Eye, EyeOff, KeyRound, TriangleAlert } from 'lucide-react';
import { useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { SIGNED_OUT_KEY } from '@/components/app-shell';
import { AuthLayout } from '@/components/auth/auth-layout';
// DEVELOPMENT ONLY: remove with components/auth/dev-accounts.tsx.
import { DevAccounts } from '@/components/auth/dev-accounts';
import { dropDots, measureDots, mergeDots } from '@/components/auth/password-motion';
import { IconTile } from '@/components/ui/icon-tile';
import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { settled, useMotionScope } from '@/design/motion';
import { ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';

/** Only same-site relative paths are allowed as post-login destinations (no open redirects). */
function safeRedirect(target: string | undefined) {
  if (!target) return '/';
  try {
    const url = new URL(target, window.location.origin);
    return url.origin === window.location.origin && url.pathname !== '/login'
      ? `${url.pathname}${url.search}${url.hash}`
      : '/';
  } catch {
    return '/';
  }
}

export const Route = createFileRoute('/login')({
  // A plain check, not zod: this runs at start-up, and zod would then ship in the first download.
  validateSearch: (search: Record<string, unknown>): { redirect?: string } => ({
    redirect: typeof search.redirect === 'string' ? search.redirect : undefined,
  }),
  beforeLoad: ({ context, search }) => {
    if (context.auth?.state.status === 'authenticated') {
      throw redirect({ href: safeRedirect(search.redirect) });
    }
  },
  component: LoginPage,
});

function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const search = Route.useSearch();
  const [showPassword, setShowPassword] = useState(false);
  const [capsLock, setCapsLock] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  // Shown once after choosing "Sign out" in this tab.
  const [signedOut] = useState(() => {
    const v = sessionStorage.getItem(SIGNED_OUT_KEY) === '1';
    sessionStorage.removeItem(SIGNED_OUT_KEY);
    return v;
  });
  // Signed in: the dots become a check and the page steps away before the app opens.
  const [welcomed, setWelcomed] = useState(false);
  const scope = useMotionScope();
  const page = useRef<HTMLDivElement>(null);
  const submitRef = useRef<HTMLButtonElement>(null);
  const passwordEl = useRef<HTMLInputElement | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    setValue,
    setFocus,
    formState: { errors, isSubmitting },
  } = useForm<LoginRequest>({
    resolver: zodResolver(LoginRequestSchema),
    defaultValues: { identifier: '', password: '' },
  });
  const passwordField = register('password');

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      // Credentials accepted: the dots become a check and the page steps away; only then does
      // the session start (which re-runs route guards) and the app open.
      await login(values, {
        beforeEnter: async () => {
          setWelcomed(true);
          const input = passwordEl.current;
          const seal = input ? await mergeDots(scope, input, measureDots(input)) : undefined;
          const leave = { duration: 'exit', easing: 'in' } as const;
          if (seal) scope.animate(seal, { opacity: [1, 0] }, leave);
          if (page.current) {
            await settled(
              scope.animate(
                page.current,
                { opacity: [1, 0], transform: ['scale(1)', 'scale(0.98) translateY(-6px)'] },
                leave,
              ),
            );
          }
        },
      });
    } catch (e) {
      if (e instanceof ApiError && e.code === ErrorCode.INVALID_CREDENTIALS) {
        // The password falls out of the field; the field is empty and ready to try again.
        const input = passwordEl.current;
        const slots = input ? measureDots(input) : null;
        setValue('password', '');
        setError('password', { message: e.message }, { shouldFocus: true });
        if (input && slots) {
          scope.frame(() =>
            dropDots(scope, input, slots, {
              ledge: submitRef.current,
              card: page.current?.closest('main') ?? input,
            }),
          );
        }
        return;
      }
      if (e instanceof ApiError) {
        for (const fe of e.fieldErrors) {
          if (fe.path === 'identifier' || fe.path === 'password') {
            setError(fe.path, { message: fe.message });
          }
        }
        if (!e.fieldErrors.length) setFormError(e.message);
      } else {
        setFormError('Something went wrong. Please try again.');
      }
      return;
    }
    await navigate({ href: safeRedirect(search.redirect), replace: true });
  });
  const busy = isSubmitting || welcomed;

  return (
    <AuthLayout footer="On a shared computer? Sign out when you're done.">
      <div ref={page} className="stagger">
        <span
          className={cn(
            surface.pill,
            'mx-auto flex h-8 w-fit items-center gap-2 px-3.5 text-sm font-medium text-ink-muted',
          )}
        >
          <span className="size-2 rounded-full bg-accent" />
          {signedOut ? 'Signed out safely' : greeting()}
        </span>
        <h1 className={cn(text.display, 'mt-5 text-center')}>
          {signedOut ? "You're signed out" : 'Welcome back'}
        </h1>
        <p className={cn(text.subtitle, 'mt-2 text-center')}>
          {signedOut
            ? 'Your session on this device has ended. Sign in again to pick up where you left off.'
            : 'Sign in with the account your college gave you.'}
        </p>

        <form onSubmit={onSubmit} noValidate className="mt-9 grid gap-5">
          {formError && (
            <div
              role="alert"
              className="animate-pop-in flex gap-2.5 rounded-tile bg-danger-soft px-4 py-3 text-md text-danger"
            >
              <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
              <span>{formError}</span>
            </div>
          )}

          <FormField id="identifier" label="Username or email" error={errors.identifier?.message}>
            <Input
              id="identifier"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              autoFocus
              placeholder="e.g. s.2401"
              className="h-12 bg-surface"
              aria-invalid={!!errors.identifier}
              aria-describedby={errors.identifier ? 'identifier-error' : undefined}
              {...register('identifier')}
            />
          </FormField>

          <FormField
            id="password"
            label="Password"
            error={errors.password?.message}
            hint={capsLock ? 'Caps Lock is on' : undefined}
          >
            <div className="relative">
              <Input
                id="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                className={cn(
                  'h-12 bg-surface pr-12',
                  welcomed &&
                    'border-success text-transparent caret-transparent ring-[3px] ring-success-soft focus-visible:border-success focus-visible:ring-success-soft',
                )}
                readOnly={welcomed}
                onKeyUp={(e) => setCapsLock(e.getModifierState('CapsLock'))}
                onKeyDown={(e) => setCapsLock(e.getModifierState('CapsLock'))}
                aria-invalid={!!errors.password}
                aria-describedby={errors.password ? 'password-error' : undefined}
                {...passwordField}
                ref={(el) => {
                  passwordField.ref(el);
                  passwordEl.current = el;
                }}
              />
              <button
                type="button"
                onClick={() => setShowPassword((s) => !s)}
                className="absolute inset-y-0 right-0 grid w-12 place-items-center rounded-r-input text-ink-muted transition-colors hover:text-ink"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                aria-pressed={showPassword}
              >
                {showPassword ? (
                  <EyeOff className="size-[18px]" />
                ) : (
                  <Eye className="size-[18px]" />
                )}
              </button>
            </div>
          </FormField>

          <Button
            ref={submitRef}
            type="submit"
            size="lg"
            loading={isSubmitting && !welcomed}
            disabled={welcomed}
            className="group mt-2 h-14 w-full justify-between pl-7 pr-2 text-base disabled:bg-primary disabled:text-primary-foreground"
          >
            {/* Each label rises in as the real state changes. */}
            <span
              key={welcomed ? 'w' : isSubmitting ? 's' : 'i'}
              className={busy ? 'animate-swap' : undefined}
            >
              {welcomed ? 'Welcome back' : isSubmitting ? 'Signing in' : 'Sign in'}
            </span>
            <span className="ml-auto grid size-10 place-items-center rounded-full bg-primary-foreground/10 transition-transform duration-[var(--dur-element)] group-hover:translate-x-0.5">
              {welcomed ? (
                <Check key="ok" className="animate-pop-in" aria-hidden />
              ) : (
                <ArrowRight aria-hidden />
              )}
            </span>
          </Button>
          <p role="status" className="sr-only">
            {welcomed ? 'Signed in. Opening AI LAB…' : ''}
          </p>
        </form>

        <p className="mt-5 text-center">
          <Link
            to="/forgot-password"
            className="rounded-full text-md font-medium text-ink-muted underline-offset-4 transition-colors hover:text-ink hover:underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
          >
            Forgot password?
          </Link>
        </p>

        {/* DEVELOPMENT ONLY: dropped from production builds. */}
        {import.meta.env.DEV && (
          <DevAccounts
            disabled={busy}
            onPick={(identifier, password) => {
              setFormError(null);
              setValue('identifier', identifier, { shouldValidate: true });
              if (password) {
                setValue('password', password);
                void onSubmit();
              } else {
                setValue('password', '');
                setFocus('password');
              }
            }}
          />
        )}
        <div className="mt-8 flex items-start gap-3 rounded-tile bg-surface/70 p-4">
          <IconTile icon={KeyRound} size="sm" />
          <p className={text.caption}>
            <span className="font-medium text-ink">First time here?</span> Your college creates your
            account. Use the username and password from your department.
          </p>
        </div>
      </div>
    </AuthLayout>
  );
}

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}
