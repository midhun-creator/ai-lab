import { Lightbulb } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { TutorOrb } from '@/components/tutor/orb';
import { useTutor } from '@/components/tutor/tutor-context';
import { Button } from '@/components/ui/button';
import { PanelToggleIcon } from '@/components/ui/panel-toggle-icon';
import { Tooltip } from '@/components/ui/tooltip';
import { text } from '@/design/system';
import { cn } from '@/lib/utils';

/**
 * The AI tutor, tucked away: a slim rail where the orb keeps watching (its eyes follow the
 * pointer, and it thinks along while a reply is on its way). Replies that arrive while the
 * panel is closed show as a count on the orb. Tap the orb or the toggle to open the chat, or
 * ask for a hint straight from the rail.
 */
export function TutorRail({
  onOpen,
  experimentId,
  className,
}: {
  onOpen: () => void;
  experimentId: string;
  className?: string;
}) {
  const t = useTutor();
  // Replies since the panel was closed.
  const replies = t.messages.filter((m) => m.role === 'tutor').length;
  const seen = useRef(replies);
  const [unread, setUnread] = useState(0);
  useEffect(() => setUnread(Math.max(0, replies - seen.current)), [replies]);

  return (
    // Builds in top to bottom once the panel has finished narrowing.
    <div
      className={cn(
        'flex h-full flex-col items-center gap-4 py-2.5 [&>*]:animate-enter [&>*:nth-child(2)]:[animation-delay:220ms] [&>*:nth-child(3)]:[animation-delay:280ms] [&>*:nth-child(4)]:[animation-delay:340ms] [&>*]:[animation-delay:160ms]',
        className,
      )}
    >
      <Tooltip label="Show the AI tutor" side="left">
        <Button variant="ghost" size="icon-sm" aria-label="Show the AI tutor" onClick={onOpen}>
          <PanelToggleIcon open={false} side="right" />
        </Button>
      </Tooltip>

      <button
        type="button"
        onClick={onOpen}
        aria-label={unread ? `Open the AI tutor, ${unread} new replies` : 'Open the AI tutor'}
        className="group relative mt-2 rounded-full transition-transform duration-[var(--dur-element)] ease-[var(--ease-out)] hover:scale-110 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-accent-soft active:scale-95"
      >
        <TutorOrb size={40} mood={t.mood} track />
        {unread > 0 && (
          <span className="animate-pop-in absolute -right-1 -top-1 grid min-w-5 place-items-center rounded-full bg-orb px-1 text-xs font-semibold text-primary-foreground ring-2 ring-surface tabular">
            {unread}
          </span>
        )}
      </button>

      {/* Reads bottom-to-top, like a book's spine. */}
      <span
        className={cn(text.overline, 'rotate-180 select-none whitespace-nowrap tracking-[0.18em]')}
        style={{ writingMode: 'vertical-rl' }}
      >
        {t.pending ? 'Thinking…' : 'AI tutor'}
      </span>

      <div className="mt-auto flex flex-col items-center gap-2">
        <Tooltip label="Give me a hint" side="left">
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Ask the AI tutor for a hint"
            disabled={t.pending}
            onClick={() => {
              onOpen();
              t.send('Give me a hint', experimentId);
            }}
          >
            <Lightbulb aria-hidden />
          </Button>
        </Tooltip>
      </div>
    </div>
  );
}
