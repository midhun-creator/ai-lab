import { useQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { LabBoard } from '@/components/learning/lab-board';
import { PageHeader } from '@/components/shell/page-header';
import { QueryView } from '@/components/ui/query-view';
import { Skeleton } from '@/components/ui/skeleton';
import { studentQueries } from '@/lib/student';

export const Route = createFileRoute('/_app/lab')({
  component: LabPage,
});

function LabPage() {
  const q = useQuery(studentQueries.labs());
  return (
    <>
      <PageHeader
        title="Lab"
        subtitle="Every experiment, from first line of code to verified code"
      />
      <QueryView query={q} skeleton={<Skeleton className="h-96 rounded-card" />}>
        {(labs) => <LabBoard labs={labs} />}
      </QueryView>
    </>
  );
}
