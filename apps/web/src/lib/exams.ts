import type {
  ExamAttemptReview,
  ExamAttemptView,
  ExamDraft,
  ExamEventReport,
  ExamMonitor,
  ExamPulse,
  ExamResponse,
  ExtendAttemptRequest,
  GradeExamAttemptRequest,
  StudentExamItem,
  StudentExamLobby,
  StudentExamResult,
  TeacherExam,
  TeacherExamItem,
} from '@ailab/contracts';
import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from './api';

/** Exams: teacher authoring and results, student lobby and results (lib/exams.ts). */

const T = ['teacher'] as const;
const S = ['student'] as const;

export const examQueries = {
  classExams: (courseId: string) =>
    queryOptions({
      queryKey: [...T, 'class', courseId, 'exams'],
      queryFn: () => api<TeacherExamItem[]>(`/teacher/courses/${courseId}/exams`),
    }),
  exam: (id: string) =>
    queryOptions({
      queryKey: [...T, 'exam', id],
      queryFn: () => api<TeacherExam>(`/teacher/exams/${id}`),
    }),
  /** The live monitor and results list; polls while students may be writing. */
  monitor: (id: string, live: boolean) =>
    queryOptions({
      queryKey: [...T, 'exam', id, 'attempts'],
      queryFn: () => api<ExamMonitor>(`/teacher/exams/${id}/attempts`),
      refetchInterval: live ? 5000 : false,
    }),
  attempt: (id: string) =>
    queryOptions({
      queryKey: [...T, 'exam-attempt', id],
      queryFn: () => api<ExamAttemptReview>(`/teacher/exam-attempts/${id}`),
    }),

  mine: () =>
    queryOptions({
      queryKey: [...S, 'exams'],
      queryFn: () => api<StudentExamItem[]>('/student/exams'),
      refetchInterval: 60_000,
    }),
  courseExams: (courseId: string) =>
    queryOptions({
      queryKey: [...S, 'exams', 'course', courseId],
      queryFn: () => api<StudentExamItem[]>(`/student/courses/${courseId}/exams`),
      refetchInterval: 60_000,
    }),
  lobby: (id: string) =>
    queryOptions({
      queryKey: [...S, 'exams', id],
      queryFn: () => api<StudentExamLobby>(`/student/exams/${id}`),
    }),
  result: (id: string) =>
    queryOptions({
      queryKey: [...S, 'exams', id, 'result'],
      queryFn: () => api<StudentExamResult>(`/student/exams/${id}/result`),
    }),
};

function useInvalidating<V, R>(fn: (v: V) => Promise<R>, key: readonly string[] = T) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: fn, onSuccess: () => qc.invalidateQueries({ queryKey: key }) });
}

export const useCreateExam = (courseId: string) =>
  useInvalidating((body: ExamDraft) =>
    api<TeacherExam>(`/teacher/courses/${courseId}/exams`, { method: 'POST', body }),
  );
export const useUpdateExam = () =>
  useInvalidating(({ id, ...body }: ExamDraft & { id: string }) =>
    api<TeacherExam>(`/teacher/exams/${id}`, { method: 'PUT', body }),
  );
export const useDeleteExam = () =>
  useInvalidating((id: string) => api(`/teacher/exams/${id}`, { method: 'DELETE' }));
export const usePublishExam = () =>
  useInvalidating((id: string) =>
    api<TeacherExam>(`/teacher/exams/${id}/publish`, { method: 'POST', body: {} }),
  );
export const useUnpublishExam = () =>
  useInvalidating((id: string) =>
    api<TeacherExam>(`/teacher/exams/${id}/unpublish`, { method: 'POST', body: {} }),
  );
export const useReleaseExam = () =>
  useInvalidating((id: string) =>
    api<ExamMonitor>(`/teacher/exams/${id}/release`, { method: 'POST', body: {} }),
  );
export const useGradeAttempt = (attemptId: string) =>
  useInvalidating((body: GradeExamAttemptRequest) =>
    api<ExamAttemptReview>(`/teacher/exam-attempts/${attemptId}/grades`, { method: 'PUT', body }),
  );
export const useExtendAttempt = (attemptId: string) =>
  useInvalidating((body: ExtendAttemptRequest) =>
    api<ExamAttemptReview>(`/teacher/exam-attempts/${attemptId}/extend`, {
      method: 'POST',
      body,
    }),
  );

/* Taking an exam: plain calls, driven by the exam page's own state (not the query cache). */
export const examApi = {
  start: (examId: string, resumeKey?: string) =>
    api<ExamAttemptView>(`/student/exams/${examId}/start`, {
      method: 'POST',
      body: resumeKey ? { resumeKey } : {},
    }),
  save: (
    attemptId: string,
    questionId: string,
    sessionKey: string,
    response: ExamResponse | null,
  ) =>
    api<{ savedAt: string }>(`/student/exam-attempts/${attemptId}/answers/${questionId}`, {
      method: 'PUT',
      body: { sessionKey, response },
    }),
  report: (attemptId: string, body: ExamEventReport, keepalive = false) =>
    api<ExamPulse>(`/student/exam-attempts/${attemptId}/events`, {
      method: 'POST',
      body,
      keepalive,
    }),
  submit: (attemptId: string, sessionKey: string) =>
    api<{ submittedAt: string }>(`/student/exam-attempts/${attemptId}/submit`, {
      method: 'POST',
      body: { sessionKey },
    }),
};
