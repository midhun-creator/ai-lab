import { type MouseEvent } from 'react';
import { type Tint, tint as tintBg, tintSolid } from '@/design/system';
import { cn } from '@/lib/utils';

/**
 * A course's colour band with its two soft circles: the top of a course card and the
 * background of the course page banner. Opening a course from its card morphs the card's band
 * into the banner (theme.css, "Shared elements"). The name exists only while a course opens:
 * the clicked card's band takes it on click (`nameClickedBand`), the banner's through
 * `data-vt` on the root, so no other card, and no other transition, captures a band.
 * It fills its positioned parent.
 */
export function CourseBand({
  courseId,
  tint,
  variant,
}: {
  courseId: string;
  tint: Tint;
  variant: 'card' | 'banner';
}) {
  return (
    <div
      aria-hidden
      data-course-band={courseId}
      data-banner={variant === 'banner' ? '' : undefined}
      className={cn(
        'course-band absolute inset-0 overflow-hidden',
        variant === 'card' ? 'rounded-t-card' : 'rounded-card',
        tintBg[tint],
      )}
    >
      {variant === 'card' ? (
        <>
          <span
            className={cn(
              'absolute -right-6 -top-10 size-32 rounded-full opacity-40',
              tintSolid[tint],
            )}
          />
          <span
            className={cn(
              'absolute right-16 top-10 size-16 rounded-full opacity-25',
              tintSolid[tint],
            )}
          />
        </>
      ) : (
        <>
          <span
            className={cn(
              'absolute -right-10 -top-16 size-56 rounded-full opacity-40',
              tintSolid[tint],
            )}
          />
          <span
            className={cn(
              'absolute bottom-[-60px] right-40 size-32 rounded-full opacity-25',
              tintSolid[tint],
            )}
          />
        </>
      )}
    </div>
  );
}

/** Click handler for a link that opens a course: names that card's band for the morph. */
export function nameClickedBand(courseId: string) {
  return (e: MouseEvent<HTMLElement>) => {
    const band = e.currentTarget
      .closest('[data-course-card]')
      ?.querySelector<HTMLElement>(`[data-course-band="${courseId}"]`);
    if (!band) return;
    const root = document.documentElement;
    band.style.viewTransitionName = 'course-band';
    root.dataset.vt = 'course-open';
    // Cleared once the morph is over (or if a modified click kept the page here).
    window.setTimeout(() => {
      band.style.removeProperty('view-transition-name');
      if (root.dataset.vt === 'course-open') delete root.dataset.vt;
    }, 1000);
  };
}
