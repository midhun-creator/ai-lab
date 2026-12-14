import { createContext, type ReactNode, useContext } from 'react';
import { createPortal } from 'react-dom';
import { text } from '@/design/system';
import { cn } from '@/lib/utils';

/** The shell owns the header row; each page fills the title slot through this portal. */
export const TitleSlotContext = createContext<HTMLElement | null>(null);

export function PageHeader({
  title,
  subtitle,
  eyebrow,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  /** Above the title: a back link or breadcrumb. */
  eyebrow?: ReactNode;
}) {
  const slot = useContext(TitleSlotContext);
  const content = (
    <div className="animate-enter min-w-0">
      {eyebrow && <div className="mb-2">{eyebrow}</div>}
      <h1 className={text.display}>{title}</h1>
      {subtitle && <p className={cn(text.subtitle, 'mt-1')}>{subtitle}</p>}
    </div>
  );
  return slot ? createPortal(content, slot) : content;
}
