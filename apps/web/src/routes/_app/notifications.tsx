import { useQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { Bell, CheckCheck } from 'lucide-react';
import { useState } from 'react';
import { NotificationRow } from '@/components/learning/notification-item';
import { PageHeader } from '@/components/shell/page-header';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { PathLink } from '@/components/ui/path-link';
import { QueryView } from '@/components/ui/query-view';
import { Segmented } from '@/components/ui/segmented';
import { Skeleton } from '@/components/ui/skeleton';
import { layout, surface, text } from '@/design/system';
import { notificationsQuery, useMarkRead, useReadAll } from '@/lib/student';
import { cn } from '@/lib/utils';

export const Route = createFileRoute('/_app/notifications')({
  component: NotificationsPage,
});

function dayLabel(iso: string) {
  const d = new Date(iso);
  const today = new Date();
  const y = new Date(today);
  y.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return 'Today';
  if (d.toDateString() === y.toDateString()) return 'Yesterday';
  return 'Earlier';
}

function NotificationsPage() {
  const q = useQuery(notificationsQuery);
  const [tab, setTab] = useState<'all' | 'unread'>('all');
  const read = useMarkRead();
  const readAll = useReadAll();
  return (
    <>
      <PageHeader title="Notifications" subtitle="Deadlines, reviews, grades and announcements" />
      <QueryView query={q} skeleton={<Skeleton className="h-96 rounded-card" />}>
        {(d) => {
          const items = d.items.filter((n) => (tab === 'unread' ? !n.readAt : true));
          const groups = ['Today', 'Yesterday', 'Earlier']
            .map((g) => ({ g, items: items.filter((n) => dayLabel(n.createdAt) === g) }))
            .filter((x) => x.items.length);
          return (
            <div className={cn('stagger', layout.stack)}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Segmented
                  label="Show"
                  value={tab}
                  onChange={setTab}
                  options={[
                    { value: 'all', label: 'All' },
                    { value: 'unread', label: `Unread · ${d.unread}` },
                  ]}
                />
                <Button
                  variant="outline"
                  disabled={!d.unread}
                  loading={readAll.isPending}
                  onClick={() => readAll.mutate()}
                >
                  <CheckCheck aria-hidden /> Mark all as read
                </Button>
              </div>
              {groups.length ? (
                groups.map(({ g, items }) => (
                  <section key={g}>
                    <h2 className={cn(text.overline, 'mb-3')}>{g}</h2>
                    <Card className="p-2">
                      <ul className="stagger-inner">
                        {items.map((n) => (
                          <li key={n.id}>
                            <PathLink
                              to={n.link ?? '/notifications'}
                              onClick={() => !n.readAt && read.mutate(n.id)}
                              className={cn(
                                surface.row,
                                'block p-3',
                                !n.readAt && 'bg-accent-soft/30',
                              )}
                            >
                              <NotificationRow n={n} />
                            </PathLink>
                          </li>
                        ))}
                      </ul>
                    </Card>
                  </section>
                ))
              ) : (
                <EmptyState
                  icon={Bell}
                  title="All caught up"
                  description="New notifications will appear here."
                />
              )}
            </div>
          );
        }}
      </QueryView>
    </>
  );
}
