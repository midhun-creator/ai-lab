import { createFileRoute } from '@tanstack/react-router';

export const Route = createFileRoute('/_app/messages/$conversationId')({
  component: () => null,
});
