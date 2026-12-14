import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { Toaster } from '@/components/ui/toast';
import { App, createAppRouter } from './app';
import { ApiError } from './lib/api';
import { AuthProvider } from './lib/auth';
import { TutorProvider } from './components/tutor/tutor-context';
import './design/theme.css';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      // Never retry client errors (403/404/422); retry transient failures twice.
      retry: (count, err) =>
        !(err instanceof ApiError && err.status >= 400 && err.status < 500) && count < 2,
      refetchOnWindowFocus: true,
    },
  },
});

const router = createAppRouter(queryClient);

// Reuse the root if this module is re-executed by hot reload in development.
const container = document.getElementById('root') as HTMLElement & { __root?: Root };
container.__root ??= createRoot(container);
container.__root.render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <TutorProvider>
          <App router={router} queryClient={queryClient} />
        </TutorProvider>
        <Toaster />
      </AuthProvider>
    </QueryClientProvider>
  </StrictMode>,
);
