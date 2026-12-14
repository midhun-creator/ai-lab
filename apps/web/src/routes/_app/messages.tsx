import { createFileRoute, Outlet, useParams } from '@tanstack/react-router';
import { MessagesView } from '@/components/messages/messages-view';
import { PageHeader } from '@/components/shell/page-header';

/* One page for the whole messages area, so switching conversations doesn't rebuild it. */
export const Route = createFileRoute('/_app/messages')({
  component: MessagesPage,
});

function MessagesPage() {
  const { conversationId } = useParams({ strict: false }) as { conversationId?: string };
  return (
    <>
      <PageHeader title="Messages" subtitle="Your classes, groups and private chats" />
      <MessagesView conversationId={conversationId} />
      <Outlet />
    </>
  );
}
