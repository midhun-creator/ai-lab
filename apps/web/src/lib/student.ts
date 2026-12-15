import type {
  AssignmentDetail,
  StudentCourseMarks,
  AssignmentItem,
  AttendanceSummary,
  CalendarEvent,
  CourseDetail,
  CourseSummary,
  ExperimentDetail,
  LabItem,
  QuestionPaperDetail,
  QuestionPaperItem,
  NotificationList,
  PerformanceResponse,
  ResourceDetail,
  TodayResponse,
  TutorStatus,
  StudentSubmissionItem,
} from '@ailab/contracts';
import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from './api';

/** Query definitions for the student area. One key prefix, so a mutation can refresh everything. */
const S = ['student'] as const;

export const studentQueries = {
  submissions: () =>
    queryOptions({
      queryKey: [...S, 'submissions'],
      queryFn: () => api<StudentSubmissionItem[]>('/student/submissions'),
    }),
  today: () =>
    queryOptions({
      queryKey: [...S, 'today'],
      queryFn: () => api<TodayResponse>('/student/today'),
    }),
  courses: () =>
    queryOptions({
      queryKey: [...S, 'courses'],
      queryFn: () => api<CourseSummary[]>('/student/courses'),
    }),
  course: (id: string) =>
    queryOptions({
      queryKey: [...S, 'course', id],
      queryFn: () => api<CourseDetail>(`/student/courses/${id}`),
    }),
  resource: (id: string) =>
    queryOptions({
      queryKey: [...S, 'resource', id],
      queryFn: () => api<ResourceDetail>(`/student/resources/${id}`),
    }),
  labs: () =>
    queryOptions({ queryKey: [...S, 'labs'], queryFn: () => api<LabItem[]>('/student/labs') }),
  marks: (courseId: string) =>
    queryOptions({
      queryKey: [...S, 'marks', courseId],
      queryFn: () => api<StudentCourseMarks>(`/student/courses/${courseId}/marks`),
    }),
  papers: (courseId: string) =>
    queryOptions({
      queryKey: [...S, 'papers', courseId],
      queryFn: () => api<QuestionPaperItem[]>(`/student/courses/${courseId}/papers`),
    }),
  paper: (id: string) =>
    queryOptions({
      queryKey: [...S, 'paper', id],
      queryFn: () => api<QuestionPaperDetail>(`/student/papers/${id}`),
    }),
  experiment: (id: string) =>
    queryOptions({
      queryKey: [...S, 'experiment', id],
      queryFn: () => api<ExperimentDetail>(`/student/experiments/${id}`),
    }),
  assignments: () =>
    queryOptions({
      queryKey: [...S, 'assignments'],
      queryFn: () => api<AssignmentItem[]>('/student/assignments'),
    }),
  assignment: (id: string) =>
    queryOptions({
      queryKey: [...S, 'assignment', id],
      queryFn: () => api<AssignmentDetail>(`/student/assignments/${id}`),
    }),
  attendance: () =>
    queryOptions({
      queryKey: [...S, 'attendance'],
      queryFn: () => api<AttendanceSummary>('/student/attendance'),
    }),
  calendar: (from: string, to: string) =>
    queryOptions({
      queryKey: [...S, 'calendar', from, to],
      queryFn: () =>
        api<CalendarEvent[]>(
          `/student/calendar?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`,
        ),
    }),
  performance: () =>
    queryOptions({
      queryKey: [...S, 'performance'],
      queryFn: () => api<PerformanceResponse>('/student/performance'),
    }),
  tutorStatus: (experimentId?: string) =>
    queryOptions({
      queryKey: [...S, 'tutor', experimentId ?? null],
      queryFn: () =>
        api<TutorStatus>(
          `/student/tutor/status${experimentId ? `?experimentId=${experimentId}` : ''}`,
        ),
      staleTime: 5 * 60_000,
    }),
};

export const notificationsQuery = queryOptions({
  queryKey: ['notifications'],
  queryFn: () => api<NotificationList>('/notifications'),
  refetchInterval: 60_000,
});

/** After a student changes something, every derived view (Today, lists, calendar) may change. */
export function useRefreshStudent() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: S });
}

export function useCompleteResource(id: string) {
  const refresh = useRefreshStudent();
  return useMutation({
    mutationFn: () => api(`/student/resources/${id}/complete`, { method: 'POST' }),
    onSuccess: refresh,
  });
}

export function useSaveCode(id: string) {
  return useMutation({
    mutationFn: (code: string) =>
      api<{ savedAt: string; status: string }>(`/student/experiments/${id}/code`, {
        method: 'PUT',
        body: { code },
      }),
  });
}

export function useRunCode(id: string) {
  return useMutation({
    mutationFn: () => api(`/student/experiments/${id}/run`, { method: 'POST' }),
  });
}

export function useSubmitCode(id: string) {
  const refresh = useRefreshStudent();
  return useMutation({
    mutationFn: () =>
      api<{ versionNo: number; submittedAt: string }>(`/student/experiments/${id}/code/submit`, {
        method: 'POST',
      }),
    onSuccess: refresh,
  });
}

export function useSaveDraft(id: string) {
  return useMutation({
    mutationFn: (body: string) =>
      api<{ savedAt: string }>(`/student/assignments/${id}/draft`, {
        method: 'PUT',
        body: { body },
      }),
  });
}

/**
 * Submits a typed answer, an uploaded PDF, or both. It doesn't refresh the page data itself:
 * the assignment page plays its success moment first, then calls `useRefreshStudent()`.
 */
export function useSubmitAssignment(id: string) {
  return useMutation({
    mutationFn: (req: { body?: string; fileId?: string }) =>
      api<{ versionNo: number; late: boolean; submittedAt: string }>(
        `/student/assignments/${id}/submit`,
        { method: 'POST', body: req },
      ),
  });
}

/** Take back the latest submission (and its PDF) so it can be changed; refreshes on success. */
export function useWithdrawSubmission(id: string) {
  const refresh = useRefreshStudent();
  return useMutation({
    mutationFn: () => api(`/student/assignments/${id}/submission`, { method: 'DELETE' }),
    onSuccess: refresh,
  });
}

export function useMarkRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api(`/notifications/${id}/read`, { method: 'POST' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['notifications'] }),
  });
}

export function useReadAll() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api('/notifications/read-all', { method: 'POST' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['notifications'] }),
  });
}
