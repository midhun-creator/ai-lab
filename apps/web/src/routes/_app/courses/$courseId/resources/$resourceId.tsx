import type { ResourceDetail } from '@ailab/contracts';
import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { ArrowLeft, ArrowRight, Check, ExternalLink, Timer } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { toast } from '@/components/ui/toast';
import { activityLook } from '@/components/learning/activity-meta';
import { CourseTag } from '@/components/learning/course-tag';
import { PdfViewer } from '@/components/files/pdf-viewer';
import { Markdown } from '@/components/learning/markdown';
import { PageHeader } from '@/components/shell/page-header';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { IconTile } from '@/components/ui/icon-tile';
import { BackLink, QueryView } from '@/components/ui/query-view';
import { Skeleton } from '@/components/ui/skeleton';
import { layout, text } from '@/design/system';
import { studentQueries, useCompleteResource } from '@/lib/student';
import { cn } from '@/lib/utils';

export const Route = createFileRoute('/_app/courses/$courseId/resources/$resourceId')({
  component: ResourcePage,
});

function ResourcePage() {
  const { courseId, resourceId } = Route.useParams();
  const q = useQuery(studentQueries.resource(resourceId));
  return (
    <>
      <PageHeader
        eyebrow={
          <Link to="/courses/$courseId/notes" params={{ courseId }}>
            <BackLink>
              <ArrowLeft className="size-4" aria-hidden /> {q.data?.course.title ?? 'Course'} ·
              Notes
            </BackLink>
          </Link>
        }
        title={q.data?.title ?? 'Reading'}
        subtitle={q.data?.module.title}
      />
      <QueryView query={q} skeleton={<Skeleton className="h-[480px] rounded-card" />}>
        {(r) => <ResourceBody r={r} courseId={courseId} />}
      </QueryView>
    </>
  );
}

function ResourceBody({ r, courseId }: { r: ResourceDetail; courseId: string }) {
  const complete = useCompleteResource(r.id);
  const look = activityLook('RESOURCE', r.kind);
  const endRef = useRef<HTMLDivElement>(null);

  // Reading to the end of a page marks it done.
  useEffect(() => {
    if (r.completed || r.kind !== 'PAGE' || !endRef.current) return;
    const io = new IntersectionObserver(([e]) => {
      if (e?.isIntersecting && !complete.isPending && !complete.isSuccess) complete.mutate();
    });
    io.observe(endRef.current);
    return () => io.disconnect();
  }, [r.completed, r.kind, complete]);

  const done = r.completed || complete.isSuccess;

  return (
    <div className={cn('stagger grid grid-cols-1 lg:grid-cols-12', layout.gap)}>
      <Card className="p-7 sm:p-10 lg:col-span-8">
        <div className="mb-8 flex flex-wrap items-center gap-3">
          <CourseTag course={r.course} link />
          <span className={cn(text.meta, 'inline-flex items-center gap-1.5')}>
            <look.icon className="size-3.5" aria-hidden /> {look.label}
          </span>
          {r.minutes != null && (
            <span className={cn(text.meta, 'inline-flex items-center gap-1.5')}>
              <Timer className="size-3.5" aria-hidden /> {r.minutes} min
            </span>
          )}
        </div>
        {r.kind === 'PAGE' && r.body ? (
          <article className="mx-auto max-w-[68ch]">
            <Markdown source={withoutTitle(r.body, r.title)} />
          </article>
        ) : r.kind === 'FILE' && r.file ? (
          <PdfViewer file={r.file} title={r.title} />
        ) : (
          <div className="flex flex-col items-center py-10 text-center">
            <IconTile icon={look.icon} tone={look.tone} size="lg" />
            <p className={cn(text.heading, 'mt-4')}>This resource opens on another website</p>
            <p className={cn(text.caption, 'mt-1 max-w-md break-all')}>{r.url}</p>
            <Button asChild size="lg" className="mt-6" onClick={() => !done && complete.mutate()}>
              <a href={r.url ?? '#'} target="_blank" rel="noreferrer noopener">
                Open link <ExternalLink aria-hidden />
              </a>
            </Button>
          </div>
        )}
        <div ref={endRef} aria-hidden className="h-px" />
      </Card>

      <div className={cn('lg:col-span-4', layout.stack)}>
        <Card tilt="right" className="p-6 lg:sticky lg:top-8">
          <p className={text.overline}>Your progress</p>
          <div className="mt-3 flex items-center gap-3">
            <span
              className={cn(
                'grid size-11 place-items-center rounded-full transition-colors duration-[var(--dur-element)]',
                done ? 'bg-accent text-primary-foreground' : 'bg-shell text-ink-muted',
              )}
            >
              <Check className={cn('size-5', done && 'animate-pop-in')} aria-hidden />
            </span>
            <div>
              <p className={text.bodyStrong}>{done ? 'Done' : 'Not done yet'}</p>
              <p className={text.meta}>
                {done
                  ? 'Counted towards your course progress.'
                  : r.kind === 'PAGE'
                    ? 'Reach the end to finish.'
                    : r.kind === 'FILE'
                      ? 'Read the notes, then mark them done.'
                      : 'Open the link to finish.'}
              </p>
            </div>
          </div>
          {!done && (
            <Button
              variant="outline"
              className="mt-5 w-full"
              loading={complete.isPending}
              onClick={() =>
                complete.mutate(undefined, {
                  onError: () => toast.error("Couldn't save. Try again."),
                })
              }
            >
              Mark as done
            </Button>
          )}
          {r.next && (
            <div className="mt-6 border-t border-line-soft pt-5">
              <p className={text.overline}>Up next</p>
              <NextLink courseId={courseId} next={r.next} />
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}

function NextLink({
  courseId,
  next,
}: {
  courseId: string;
  next: NonNullable<ResourceDetail['next']>;
}) {
  const look = activityLook(next.kind);
  const inner = (
    <>
      <IconTile icon={look.icon} tone={look.tone} size="sm" />
      <span className="min-w-0 flex-1">
        <span className={cn(text.bodyStrong, 'block truncate')}>{next.title}</span>
        <span className={text.meta}>{look.label}</span>
      </span>
      <ArrowRight className="size-4 shrink-0" aria-hidden />
    </>
  );
  const cls =
    'mt-3 flex items-center gap-3 rounded-tile bg-shell/60 p-3 transition-colors hover:bg-shell';
  if (next.kind === 'EXPERIMENT') {
    return (
      <Link
        to="/courses/$courseId/experiments/$experimentId"
        params={{ courseId, experimentId: next.id }}
        className={cls}
      >
        {inner}
      </Link>
    );
  }
  if (next.kind === 'ASSIGNMENT') {
    return (
      <Link to="/assignments/$assignmentId" params={{ assignmentId: next.id }} className={cls}>
        {inner}
      </Link>
    );
  }
  return (
    <Link
      to="/courses/$courseId/resources/$resourceId"
      params={{ courseId, resourceId: next.id }}
      className={cls}
    >
      {inner}
    </Link>
  );
}

/** The page header already shows the title, so drop a matching first heading. */
function withoutTitle(body: string, title: string) {
  const m = /^#\s+(.+)\n+/.exec(body);
  return m && m[1]!.trim().toLowerCase() === title.trim().toLowerCase()
    ? body.slice(m[0].length)
    : body;
}
