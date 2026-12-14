import { Slot } from 'radix-ui';
import type { ComponentProps } from 'react';
import { Loader2 } from 'lucide-react';
import { button, type ButtonVariants } from '@/design/system';
import { cn } from '@/lib/utils';

/** Pills for every control; black acts, green informs (DESIGN.md §1, §6). */
/** Variants live in design/system.ts so every button in the app shares one recipe. */
export const buttonVariants = button;

export interface ButtonProps extends ComponentProps<'button'>, ButtonVariants {
  asChild?: boolean;
  loading?: boolean;
}

export function Button({
  className,
  variant,
  size,
  asChild,
  loading,
  children,
  disabled,
  ...props
}: ButtonProps) {
  const Comp = asChild ? Slot.Root : 'button';
  return (
    <Comp
      className={cn(buttonVariants({ variant, size }), className)}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...props}
    >
      {asChild ? (
        children
      ) : (
        <>
          {loading && <Loader2 className="animate-spin" aria-hidden />}
          {children}
        </>
      )}
    </Comp>
  );
}
