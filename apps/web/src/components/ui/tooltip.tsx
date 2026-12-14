import { Tooltip as T } from 'radix-ui';
import type { ReactNode } from 'react';
import { liquid, surface } from '@/design/system';
import { cn } from '@/lib/utils';

export const TooltipProvider = T.Provider;

/** Black pill tooltip (icon rail, icon buttons). */
export function Tooltip({
  label,
  side = 'right',
  disabled = false,
  children,
}: {
  label: string;
  /** Keep the trigger but show nothing (for example, when a label is already visible). */
  disabled?: boolean;
  side?: 'top' | 'right' | 'bottom' | 'left';
  children: ReactNode;
}) {
  return (
    <T.Root>
      <T.Trigger asChild>{children}</T.Trigger>
      {!disabled && (
        <T.Portal>
          <T.Content
            side={side}
            sideOffset={10}
            // Dark glass capsule. No lens or pointer light: too small and too frequent.
            className={cn(surface.float, liquid.pop, 'z-50 px-3 py-1.5 text-xs font-medium')}
          >
            {label}
          </T.Content>
        </T.Portal>
      )}
    </T.Root>
  );
}
