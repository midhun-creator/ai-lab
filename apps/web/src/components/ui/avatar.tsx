import { Avatar as AvatarPrimitive } from 'radix-ui';
import { tint, tintFor } from '@/design/system';
import { cn, initials } from '@/lib/utils';

/** Initials on a pastel circle; the colour is stable for a given name. */
export function UserAvatar({
  name,
  src,
  className,
}: {
  name: string;
  src?: string | null;
  className?: string;
}) {
  return (
    <AvatarPrimitive.Root
      className={cn('relative flex size-10 shrink-0 overflow-hidden rounded-full', className)}
    >
      {src && (
        <AvatarPrimitive.Image src={src} alt="" className="aspect-square size-full object-cover" />
      )}
      <AvatarPrimitive.Fallback
        className={cn(
          'flex size-full items-center justify-center text-sm font-semibold',
          tint[tintFor(name)],
        )}
      >
        {initials(name)}
      </AvatarPrimitive.Fallback>
    </AvatarPrimitive.Root>
  );
}
