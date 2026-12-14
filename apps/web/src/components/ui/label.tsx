import { Label as LabelPrimitive } from 'radix-ui';
import type { ComponentProps } from 'react';
import { text } from '@/design/system';
import { cn } from '@/lib/utils';

export function Label({ className, ...props }: ComponentProps<typeof LabelPrimitive.Root>) {
  return <LabelPrimitive.Root className={cn(text.label, 'select-none', className)} {...props} />;
}
