import { Dialog as D } from 'radix-ui';
import { X } from 'lucide-react';
import type { ComponentProps, ReactNode } from 'react';
import { liquid, surface, text } from '@/design/system';
import { useLiquidGlass } from '@/design/use-liquid-glass';
import { cn } from '@/lib/utils';
import { Button } from './button';

export const Dialog = D.Root;
export const DialogTrigger = D.Trigger;
export const DialogClose = D.Close;

/** Centered dialog on a blurred page. Title is required for screen readers. */
export function DialogContent({
  title,
  description,
  children,
  className,
  ref,
  ...props
}: Omit<ComponentProps<typeof D.Content>, 'title'> & {
  title: ReactNode;
  description?: ReactNode;
}) {
  // Lens only: the pointer light would wander over a form.
  const glass = useLiquidGlass({ pointer: false }, ref);
  return (
    <D.Portal>
      <D.Overlay className={cn(surface.scrim, liquid.scrim, 'fixed inset-0 z-50')} />
      <D.Content
        ref={glass}
        className={cn(
          surface.pop,
          'fixed left-1/2 top-1/2 z-50 max-h-[calc(100dvh-32px)] w-[calc(100vw-32px)] max-w-[480px] -translate-x-1/2 -translate-y-1/2 overflow-y-auto p-7',
          liquid.dialog,
          className,
        )}
        {...props}
      >
        <D.Title className={text.title}>{title}</D.Title>
        {description ? (
          <D.Description className={cn(text.caption, 'mt-1.5')}>{description}</D.Description>
        ) : (
          <D.Description className="sr-only">
            {typeof title === 'string' ? title : 'Dialog'}
          </D.Description>
        )}
        <div className="mt-5">{children}</div>
        <D.Close asChild>
          <Button
            variant="ghost"
            size="icon-sm"
            className="absolute right-4 top-4"
            aria-label="Close"
          >
            <X aria-hidden />
          </Button>
        </D.Close>
      </D.Content>
    </D.Portal>
  );
}

export function DialogActions({ children }: { children: ReactNode }) {
  return (
    <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">{children}</div>
  );
}
