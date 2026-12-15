/**
 * DEVELOPMENT ONLY. One-click sign-in with the seeded demo accounts (apps/api/prisma/seed.ts).
 *
 * - Rendered only when `import.meta.env.DEV` is true, so production builds drop it entirely.
 * - The password is never in source: it comes from VITE_DEV_LOGIN_PASSWORD in
 *   apps/web/.env.development.local (gitignored). Without it, picking an account fills only the
 *   username and leaves the password to you.
 *
 * To remove: delete this file, the <DevAccounts> line in routes/login.tsx, and
 * apps/web/.env.development.local.
 */
import { ChevronDown } from 'lucide-react';
import { useState } from 'react';
import { surface, text } from '@/design/system';
import { cn } from '@/lib/utils';

const ACCOUNTS: { role: string; id: string }[] = [
  { role: 'Student', id: 's.2401' },
  { role: 'Student', id: 's.2402' },
  { role: 'Teacher', id: 't.rahul' },
  { role: 'Teacher', id: 't.anitha' },
  { role: 'Main Admin', id: 'admin' },
  { role: 'HOD / Coordinator + Teacher (two roles)', id: 'che.admin' },
  { role: 'Suspended student (login is blocked)', id: 's.suspended' },
];

export function DevAccounts({
  onPick,
  disabled,
}: {
  /** Called with the account; `password` is undefined when no dev password is configured. */
  onPick: (identifier: string, password: string | undefined) => void;
  disabled?: boolean;
}) {
  const password = import.meta.env.VITE_DEV_LOGIN_PASSWORD as string | undefined;
  // Closed on every visit; opens when clicked.
  const [open, setOpen] = useState(false);
  const toggle = () => setOpen((o) => !o);
  return (
    <section aria-label="Development accounts" className="mt-8">
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        className="mx-auto flex items-center gap-1.5 rounded-full px-3 py-1 font-mono text-sm font-medium text-ink-muted transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        <ChevronDown
          className={cn(
            'size-4 transition-transform duration-[var(--dur-element)]',
            !open && '-rotate-90',
          )}
          aria-hidden
        />
        Development accounts
      </button>
      {open && (
        <div className="animate-pop-in mt-3 grid gap-2">
          {ACCOUNTS.map((a) => (
            <button
              key={a.id}
              type="button"
              disabled={disabled}
              onClick={() => onPick(a.id, password)}
              className={cn(
                surface.tile,
                'flex items-center justify-between gap-4 px-4 py-3 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-50',
              )}
            >
              <span className={text.body}>{a.role}</span>
              <span className="font-mono text-md text-accent-deep">{a.id}</span>
            </button>
          ))}
          <p className={cn(text.meta, 'text-center')}>
            {password
              ? 'Development build only · click an account to sign in'
              : 'Development build only · fills the username. Set VITE_DEV_LOGIN_PASSWORD in apps/web/.env.development.local to sign in with one click.'}
          </p>
        </div>
      )}
    </section>
  );
}
