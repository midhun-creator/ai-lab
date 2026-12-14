import { DropdownMenu as DM } from 'radix-ui';
import type { ComponentProps } from 'react';
import { menu, liquid, surface } from '@/design/system';
import { useLiquidGlass } from '@/design/use-liquid-glass';
import { SlidingIndicator } from './sliding-indicator';
import { cn } from '@/lib/utils';

export const DropdownMenu = DM.Root;
export const DropdownMenuTrigger = DM.Trigger;
export const DropdownMenuGroup = DM.Group;

/** Grey smoke glass with white text; a white menu when glass is off. */
export function DropdownMenuContent({
  className,
  sideOffset = 10,
  ref,
  children,
  ...props
}: ComponentProps<typeof DM.Content>) {
  const glass = useLiquidGlass({}, ref);
  return (
    <DM.Portal>
      <DM.Content
        ref={glass}
        sideOffset={sideOffset}
        className={cn(
          surface.menu,
          liquid.pop,
          'relative z-50 min-w-56 overflow-hidden p-2',
          className,
        )}
        {...props}
      >
        {/* One highlight glides between items as the pointer or arrow keys move. */}
        <SlidingIndicator active="[data-highlighted]" className={menu.highlight} />
        {children}
      </DM.Content>
    </DM.Portal>
  );
}

/** `tone="danger"` for destructive items: white text, red icon. */
export function DropdownMenuItem({
  className,
  tone,
  ...props
}: ComponentProps<typeof DM.Item> & { tone?: 'danger' }) {
  return (
    <DM.Item className={cn(menu.item, tone === 'danger' && menu.danger, className)} {...props} />
  );
}

export function DropdownMenuLabel({ className, ...props }: ComponentProps<typeof DM.Label>) {
  return <DM.Label className={cn('px-3 py-2', className)} {...props} />;
}

export function DropdownMenuSeparator({
  className,
  ...props
}: ComponentProps<typeof DM.Separator>) {
  return <DM.Separator className={cn(menu.separator, className)} {...props} />;
}
