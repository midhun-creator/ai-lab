import { CircleAlert, CircleCheck, X } from 'lucide-react';
import { toast as sonner, Toaster as SonnerToaster } from 'sonner';
import { surface } from '@/design/system';
import { useLiquidGlass } from '@/design/use-liquid-glass';
import { cn } from '@/lib/utils';

type Tone = 'success' | 'error';
type Options = { description?: string };

/**
 * Toasts in dark Liquid Glass. Sonner still stacks, times, pauses on hover and swipes them
 * away; the glass sits on our own element inside its toast, clear of Sonner's styles and
 * pseudo-elements. Same calls as before: toast.success(title, { description }).
 */
function show(tone: Tone, title: string, options?: Options) {
  return sonner.custom((id) => (
    <GlassToast id={id} tone={tone} title={title} description={options?.description} />
  ));
}

export const toast = {
  success: (title: string, options?: Options) => show('success', title, options),
  error: (title: string, options?: Options) => show('error', title, options),
};

function GlassToast({
  id,
  tone,
  title,
  description,
}: {
  id: string | number;
  tone: Tone;
  title: string;
  description?: string;
}) {
  const glass = useLiquidGlass<HTMLDivElement>();
  const Icon = tone === 'success' ? CircleCheck : CircleAlert;
  return (
    <div
      ref={glass}
      role={tone === 'error' ? 'alert' : 'status'}
      className={cn(
        surface.toast,
        'toast-glass flex h-full w-[var(--width)] max-w-[calc(100vw-32px)] items-start gap-3 py-3 pl-4 pr-2',
      )}
    >
      <Icon
        className={cn(
          'mt-0.5 size-[18px] shrink-0',
          tone === 'success' ? 'text-data-sage' : 'text-danger-bright',
        )}
        aria-hidden
      />
      <div className="min-w-0 flex-1 py-px">
        <p className="text-md font-medium leading-5">{title}</p>
        {description && <p className="mt-0.5 text-sm text-primary-foreground/70">{description}</p>}
      </div>
      <button
        type="button"
        onClick={() => sonner.dismiss(id)}
        aria-label="Dismiss"
        className="grid size-7 shrink-0 place-items-center rounded-full text-primary-foreground/70 transition-colors duration-[var(--dur-micro)] hover:bg-primary-foreground/10 hover:text-primary-foreground"
      >
        <X className="size-4" aria-hidden />
      </button>
    </div>
  );
}

/** Mounted once at the root. */
export function Toaster() {
  return <SonnerToaster position="top-right" />;
}
