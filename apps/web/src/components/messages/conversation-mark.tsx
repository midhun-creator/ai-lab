import type { ConversationSummary } from '@ailab/contracts';
import { Hash, Megaphone } from 'lucide-react';
import { UserAvatar } from '@/components/ui/avatar';
import { type Tint, tint, tintFor } from '@/design/system';
import { cn, initials } from '@/lib/utils';

const TINTS = Object.keys(tint) as Tint[];
const asTint = (t: string | undefined): Tint => (TINTS.includes(t as Tint) ? (t as Tint) : 'sage');

/** A green dot that pulses gently while someone has the app open. */
export function PresenceDot({ online, className }: { online: boolean; className?: string }) {
  if (!online) return null;
  return (
    <span
      className={cn(
        'absolute bottom-0 right-0 grid size-3.5 place-items-center rounded-full bg-surface',
        className,
      )}
    >
      <span className="relative size-2.5 rounded-full bg-success">
        <span className="animate-presence absolute inset-0 rounded-full bg-success" aria-hidden />
      </span>
    </span>
  );
}

/**
 * The face of a conversation: a person's avatar with presence; a group's faces fanned like
 * cards; a class channel as a tile in its course colour with the course code.
 */
export function ConversationMark({
  c,
  size = 'md',
}: {
  c: Pick<
    ConversationSummary,
    'kind' | 'title' | 'course' | 'faces' | 'online' | 'posting' | 'other'
  >;
  size?: 'sm' | 'md' | 'lg';
}) {
  const box = size === 'lg' ? 'size-14' : size === 'sm' ? 'size-9' : 'size-11';
  if (c.kind === 'DIRECT')
    return (
      <span className={cn('relative shrink-0', box)}>
        <UserAvatar name={c.title} className={cn(box, size === 'lg' && 'text-lg')} />
        <PresenceDot online={c.online} />
      </span>
    );
  if (c.kind === 'CLASS') {
    const t = asTint(c.course?.tint);
    const code = c.course?.code ?? '#';
    return (
      <span
        className={cn(
          'relative grid shrink-0 place-items-center rounded-tile font-semibold tracking-[-0.02em]',
          tint[t],
          box,
          size === 'lg' ? 'text-md' : 'text-xs',
        )}
        aria-hidden
      >
        <span className="leading-none">{code.replace(/^[A-Za-z]+/, '') || code.slice(0, 3)}</span>
        <span className="absolute -bottom-1 -right-1 grid size-5 place-items-center rounded-full bg-surface text-ink-muted ring-2 ring-surface">
          {c.posting === 'STAFF' ? <Megaphone className="size-3" /> : <Hash className="size-3" />}
        </span>
      </span>
    );
  }
  const faces = c.faces.slice(0, 3);
  return (
    <span className={cn('relative shrink-0', box)} aria-hidden>
      {faces.length === 0 ? (
        <span
          className={cn(
            'grid size-full place-items-center rounded-tile font-semibold',
            tint[tintFor(c.title)],
          )}
        >
          {initials(c.title)}
        </span>
      ) : (
        faces.map((f, i) => (
          <span
            key={f.id}
            className={cn(
              'absolute grid place-items-center rounded-full font-semibold ring-2 ring-surface',
              tint[tintFor(f.name)],
              size === 'lg'
                ? 'size-9 text-sm'
                : size === 'sm'
                  ? 'size-6 text-xs'
                  : 'size-7 text-xs',
            )}
            style={{
              left: `${[0, 38, 18][i]}%`,
              top: `${[0, 12, 46][i]}%`,
              zIndex: 3 - i,
              transform: `rotate(${[-6, 5, -2][i]}deg)`,
            }}
          >
            {initials(f.name)}
          </span>
        ))
      )}
    </span>
  );
}
