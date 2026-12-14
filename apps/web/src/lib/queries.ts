import type { Session } from '@ailab/contracts';
import { api } from './api';

export const sessionsQuery = {
  queryKey: ['auth', 'sessions'],
  queryFn: () => api<Session[]>('/auth/sessions'),
};
