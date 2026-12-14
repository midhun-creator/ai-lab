import { Popover as P } from 'radix-ui';
import type { ComponentProps } from 'react';
import { liquid, surface } from '@/design/system';
import { useLiquidGlass } from '@/design/use-liquid-glass';
import { cn } from '@/lib/utils';

export const Popover = P.Root;
export const PopoverTrigger = P.Trigger;
export const PopoverAnchor = P.Anchor;

/**
 * A floating panel under its trigger. It grows out of the trigger and shrinks back into it
 * (theme.css, Liquid Glass motion). Opening focuses the panel itself, not its first button, so no
 * focus ring lands on "Mark all read"; Tab still moves into it.
 */
export function PopoverContent({
  className,
  sideOffset = 12,
  onOpenAutoFocus,
  ref,
  ...props
}: ComponentProps<typeof P.Content>) {
  const glass = useLiquidGlass({}, ref);
  return (
    <P.Portal>
      <P.Content
        ref={glass}
        sideOffset={sideOffset}
        onOpenAutoFocus={(e) => {
          onOpenAutoFocus?.(e);
          if (e.defaultPrevented) return;
          e.preventDefault();
          (e.currentTarget as HTMLElement).focus({ preventScroll: true });
        }}
        className={cn(surface.pop, liquid.pop, 'z-50 w-[380px] p-5', className)}
        {...props}
      />
    </P.Portal>
  );
}
