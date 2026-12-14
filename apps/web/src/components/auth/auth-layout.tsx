import type { ReactNode } from 'react';
import { Logo } from '@/components/logo';
import { text } from '@/design/system';
import { cn } from '@/lib/utils';

/** Frame shared by the sign-in and password-recovery pages: the shell card with one centred column. */
export function AuthLayout({ children, footer }: { children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="min-h-dvh bg-page p-2 sm:p-3">
      <div className="mx-auto flex min-h-[calc(100dvh-16px)] max-w-[1600px] flex-col rounded-card bg-frame px-4 py-6 sm:min-h-[calc(100dvh-24px)] sm:rounded-shell sm:px-8 lg:px-12">
        <Logo />
        <main className="mx-auto flex w-full max-w-[420px] flex-1 flex-col justify-center py-10">
          {children}
        </main>
        {footer && <p className={cn(text.meta, 'text-center')}>{footer}</p>}
      </div>
    </div>
  );
}
