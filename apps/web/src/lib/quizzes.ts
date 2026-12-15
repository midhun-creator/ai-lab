import type {
  QuizAnswersRequest,
  QuizAttemptReview,
  QuizAttemptRow,
  QuizGradesRequest,
  QuizListItem,
  QuizRequest,
  StudentQuiz,
  StudentQuizItem,
  TeacherQuiz,
} from '@ailab/contracts';
import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from './api';

/** Course quizzes: teacher authoring and marking, student answering and results. */

const T = ['teacher'] as const;
const S = ['student'] as const;

export const quizQueries = {
  classQuizzes: (courseId: string) =>
    queryOptions({
      queryKey: [...T, 'class', courseId, 'quizzes'],
      queryFn: () => api<QuizListItem[]>(`/teacher/courses/${courseId}/quizzes`),
    }),
  quiz: (id: string) =>
    queryOptions({
      queryKey: [...T, 'quiz', id],
      queryFn: () => api<TeacherQuiz>(`/teacher/quizzes/${id}`),
    }),
  attempts: (id: string) =>
    queryOptions({
      queryKey: [...T, 'quiz', id, 'attempts'],
      queryFn: () => api<QuizAttemptRow[]>(`/teacher/quizzes/${id}/attempts`),
    }),
  attempt: (id: string) =>
    queryOptions({
      queryKey: [...T, 'quiz-attempt', id],
      queryFn: () => api<QuizAttemptReview>(`/teacher/quiz-attempts/${id}`),
    }),
  mine: () =>
    queryOptions({
      queryKey: [...S, 'quizzes'],
      queryFn: () => api<StudentQuizItem[]>('/student/quizzes'),
    }),
  courseQuizzes: (courseId: string) =>
    queryOptions({
      queryKey: [...S, 'quizzes', 'course', courseId],
      queryFn: () => api<StudentQuizItem[]>(`/student/courses/${courseId}/quizzes`),
    }),
  studentQuiz: (id: string) =>
    queryOptions({
      queryKey: [...S, 'quizzes', id],
      queryFn: () => api<StudentQuiz>(`/student/quizzes/${id}`),
    }),
};

function useInvalidating<V, R>(fn: (v: V) => Promise<R>, key: readonly string[] = T) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: fn, onSuccess: () => qc.invalidateQueries({ queryKey: key }) });
}

export const useCreateQuiz = (courseId: string) =>
  useInvalidating((body: QuizRequest) =>
    api<{ id: string }>(`/teacher/courses/${courseId}/quizzes`, { method: 'POST', body }),
  );
export const useUpdateQuiz = (id: string) =>
  useInvalidating((body: QuizRequest) => api(`/teacher/quizzes/${id}`, { method: 'PUT', body }));
export const useDeleteQuiz = () =>
  useInvalidating((id: string) => api(`/teacher/quizzes/${id}`, { method: 'DELETE' }));
export const useQuizAction = (id: string) =>
  useInvalidating((action: 'publish' | 'unpublish' | 'release') =>
    api(`/teacher/quizzes/${id}/${action}`, { method: 'POST', body: {} }),
  );
export const useGradeQuizAttempt = (attemptId: string) =>
  useInvalidating((body: QuizGradesRequest) =>
    api<QuizAttemptReview>(`/teacher/quiz-attempts/${attemptId}/grades`, { method: 'PUT', body }),
  );

/* Answering: plain calls, so the page keeps its own answers while it saves. */
export const quizApi = {
  save: (id: string, body: QuizAnswersRequest) =>
    api<{ savedAt: string }>(`/student/quizzes/${id}/answers`, { method: 'PUT', body }),
  submit: (id: string, body: QuizAnswersRequest) =>
    api<StudentQuiz>(`/student/quizzes/${id}/submit`, { method: 'POST', body }),
};
