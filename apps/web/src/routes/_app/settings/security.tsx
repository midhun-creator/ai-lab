import {
  type ChangePasswordRequest,
  ChangePasswordRequestSchema,
  type Session,
} from '@ailab/contracts';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { Laptop, Smartphone } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { toast } from '@/components/ui/toast';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { api, ApiError } from '@/lib/api';
import { sessionsQuery } from '@/lib/queries';
import { surface } from '@/design/system';
import { cn, describeDevice, formatRelative } from '@/lib/utils';

export const Route = createFileRoute('/_app/settings/security')({
  loader: ({ context }) => context.queryClient.ensureQueryData(sessionsQuery),
  component: SecurityPage,
});

function SecurityPage() {
  return (
    <div className="stagger grid items-start gap-5 lg:grid-cols-2">
      <SessionsCard />
      <ChangePasswordCard />
    </div>
  );
}

function SessionsCard() {
  const qc = useQueryClient();
  const { data, isPending } = useQuery(sessionsQuery);
  const revoke = useMutation({
    mutationFn: (id: string) => api(`/auth/sessions/${id}`, { method: 'DELETE' }),
    onMutate: async (id) => {
      // Optimistic: remove immediately, restore on failure.
      await qc.cancelQueries({ queryKey: sessionsQuery.queryKey });
      const prev = qc.getQueryData<Session[]>(sessionsQuery.queryKey);
      qc.setQueryData<Session[]>(sessionsQuery.queryKey, (s) => s?.filter((x) => x.id !== id));
      return { prev };
    },
    onError: (e, _id, ctx) => {
      qc.setQueryData(sessionsQuery.queryKey, ctx?.prev);
      toast.error(e instanceof ApiError ? e.message : 'Could not sign out that device.');
    },
    onSuccess: () => toast.success('Device signed out'),
    onSettled: () => qc.invalidateQueries({ queryKey: sessionsQuery.queryKey }),
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Where you're signed in</CardTitle>
        <CardDescription>Sign out any device you don't recognise.</CardDescription>
      </CardHeader>
      <CardContent>
        {isPending ? (
          <div className="space-y-2">
            <Skeleton className="h-16" />
            <Skeleton className="h-16" />
          </div>
        ) : (
          <ul className="-mx-2">
            {data?.map((s) => {
              const device = describeDevice(s.userAgent);
              const Icon = /iOS|Android|Mobile/.test(device) ? Smartphone : Laptop;
              return (
                <li key={s.id} className={cn(surface.row, 'flex items-center gap-3 px-2 py-3')}>
                  <span className="grid size-12 shrink-0 place-items-center rounded-full bg-data-lavender-soft text-info">
                    <Icon className="size-5" strokeWidth={1.75} aria-hidden />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-2 truncate text-base font-semibold">
                      {device}
                      {s.current && <Badge tone="success">This device</Badge>}
                    </p>
                    <p className="truncate text-sm text-ink-muted">
                      {s.ip ?? 'Unknown location'} · active {formatRelative(s.lastUsedAt)}
                    </p>
                  </div>
                  {!s.current && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => revoke.mutate(s.id)}
                      disabled={revoke.isPending && revoke.variables === s.id}
                    >
                      Sign out
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

function ChangePasswordCard() {
  const qc = useQueryClient();
  const form = useForm<ChangePasswordRequest & { confirm: string }>({
    resolver: zodResolver(
      ChangePasswordRequestSchema.extend({
        confirm: ChangePasswordRequestSchema.shape.newPassword,
      }).refine((v) => v.newPassword === v.confirm, {
        path: ['confirm'],
        message: 'Passwords do not match.',
      }),
    ),
    defaultValues: { currentPassword: '', newPassword: '', confirm: '' },
  });
  const { errors, isSubmitting } = form.formState;

  const onSubmit = form.handleSubmit(async ({ currentPassword, newPassword }) => {
    try {
      await api('/auth/password/change', {
        method: 'POST',
        body: { currentPassword, newPassword },
      });
      form.reset();
      toast.success('Password changed. Other devices have been signed out.');
      void qc.invalidateQueries({ queryKey: sessionsQuery.queryKey });
    } catch (e) {
      if (e instanceof ApiError && e.fieldErrors.length) {
        for (const fe of e.fieldErrors) {
          form.setError(fe.path as 'currentPassword' | 'newPassword', { message: fe.message });
        }
      } else {
        toast.error(e instanceof ApiError ? e.message : 'Could not change your password.');
      }
    }
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Change password</CardTitle>
        <CardDescription>Changing it signs you out everywhere else.</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} noValidate className="grid gap-5">
          <FormField
            id="currentPassword"
            label="Current password"
            error={errors.currentPassword?.message}
          >
            <Input
              id="currentPassword"
              type="password"
              autoComplete="current-password"
              aria-invalid={!!errors.currentPassword}
              {...form.register('currentPassword')}
            />
          </FormField>
          <FormField
            id="newPassword"
            label="New password"
            error={errors.newPassword?.message}
            hint="At least 10 characters, with letters and a number."
          >
            <Input
              id="newPassword"
              type="password"
              autoComplete="new-password"
              aria-invalid={!!errors.newPassword}
              {...form.register('newPassword')}
            />
          </FormField>
          <FormField id="confirm" label="Confirm new password" error={errors.confirm?.message}>
            <Input
              id="confirm"
              type="password"
              autoComplete="new-password"
              aria-invalid={!!errors.confirm}
              {...form.register('confirm')}
            />
          </FormField>
          <Button type="submit" loading={isSubmitting} className="mt-1 justify-self-end">
            Update password
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
