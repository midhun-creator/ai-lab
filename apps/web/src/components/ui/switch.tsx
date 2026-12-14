import { Switch as S } from 'radix-ui';
import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

export function Switch({ className, ...props }: ComponentProps<typeof S.Root>) {
  return (
    <S.Root
      className={cn(
        'relative inline-flex h-[26px] w-[44px] shrink-0 cursor-pointer items-center rounded-full bg-control-off p-[3px] transition-colors duration-[var(--dur-toggle)] data-[state=checked]:bg-accent disabled:opacity-50',
        className,
      )}
      {...props}
    >
      <S.Thumb className="block size-5 rounded-full bg-knob shadow-knob transition-transform duration-[var(--dur-spring-snappy)] ease-[var(--spring-snappy)] data-[state=checked]:translate-x-[18px]" />
    </S.Root>
  );
}
