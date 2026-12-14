import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { Timer } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { IconTile } from '@/components/ui/icon-tile';
import { layout, text } from '@/design/system';
import { formatTime } from '@/lib/dates';
import { examQueries } from '@/lib/exams';
import { cn } from '@/lib/utils';
import { minutesLabel } from './exam-meta';

/** On Today: exams open right now (or in progress), above everything else. */
export function LiveExams() {
  const q = useQuery(examQueries.mine());
  const live = (q.data ?? []).filter((e) => e.state === 'open' || e.state === 'in_progress');
  if (!live.length) return null;
  return (
    <div className={cn('mb-5 grid', layout.gap)}>
      {live.map((e) => (
        <Card key={e.id} className={cn(layout.pad, 'flex flex-wrap items-center gap-4')}>
          <IconTile icon={Timer} tone="sage" />
          <div className="min-w-0 flex-1 basis-60">
            <p className={text.overline}>
              {e.state === 'in_progress' ? 'Exam in progress' : 'Exam open now'} · {e.course.code}
            </p>
            <p className={cn(text.rowTitle, 'mt-1')}>{e.title}</p>
            <p className={text.meta}>
              {minutesLabel(e.durationMinutes)} · closes {formatTime(e.closesAt)}
            </p>
          </div>
          <Button asChild>
            <Link to="/exam/$examId" params={{ examId: e.id }}>
              {e.state === 'in_progress' ? 'Resume exam' : 'Start exam'}
            </Link>
          </Button>
        </Card>
      ))}
    </div>
  );
}
