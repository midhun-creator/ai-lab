import type {
  IntegrityPairDetail,
  IntegrityRunDetail,
  IntegritySource,
  IntegrityTask,
  IntegrityTaskItem,
  IntegrityVerdictRequest,
  RunIntegrityRequest,
} from '@ailab/contracts';
import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from './api';

/** Code similarity checks (teacher only). */

const K = ['teacher', 'integrity'] as const;
export const sourcePath = (s: IntegritySource) => (s === 'LAB' ? 'lab' : 'assignment');

export const integrityQueries = {
  overview: () =>
    queryOptions({
      queryKey: [...K, 'overview'],
      queryFn: () => api<IntegrityTaskItem[]>('/teacher/integrity'),
    }),
  task: (source: 'lab' | 'assignment', id: string) =>
    queryOptions({
      queryKey: [...K, 'task', source, id],
      queryFn: () => api<IntegrityTask>(`/teacher/integrity/tasks/${source}/${id}`),
    }),
  /** Polls while the check is still running. */
  run: (id: string) =>
    queryOptions({
      queryKey: [...K, 'run', id],
      queryFn: () => api<IntegrityRunDetail>(`/teacher/integrity/runs/${id}`),
      refetchInterval: (q) => (q.state.data?.status === 'RUNNING' ? 700 : false),
    }),
  pair: (id: string) =>
    queryOptions({
      queryKey: [...K, 'pair', id],
      queryFn: () => api<IntegrityPairDetail>(`/teacher/integrity/pairs/${id}`),
    }),
};

export function useRunCheck() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: RunIntegrityRequest) =>
      api<{ id: string; status: string }>('/teacher/integrity/runs', { method: 'POST', body }),
    onSuccess: () => qc.invalidateQueries({ queryKey: K }),
  });
}

export function useSetVerdict(pairId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: IntegrityVerdictRequest) =>
      api<{ id: string }>(`/teacher/integrity/pairs/${pairId}/verdict`, { method: 'PUT', body }),
    onSuccess: () => qc.invalidateQueries({ queryKey: K }),
  });
}
