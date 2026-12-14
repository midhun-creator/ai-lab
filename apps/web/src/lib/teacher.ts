import type {
  ArchivedClassItem,
  UpdateAnnouncementRequest,
  UpdateSessionRequest,
  ClassOptions,
  CreateClassRequest,
  EnrolCandidates,
  EnrolRequest,
  TeacherExperiment,
  TeacherPaper,
  TeacherResource,
  UpdateAssignmentRequest,
  UpdateClassRequest,
  UpdateExperimentRequest,
  UpdatePaperRequest,
  UpdateResourceRequest,
  ClassContent,
  ClassLabItem,
  ClassOverview,
  ClassRoster,
  ContentStatus,
  CreateAnnouncementRequest,
  CreateExperimentRequest,
  CreateModuleRequest,
  CreatePaperRequest,
  CreateResourceRequest,
  CreateSessionRequest,
  GradebookClass,
  SaveAttendanceRequest,
  SessionDetail,
  TeacherClassItem,
  TeacherOverview,
  TeacherPaperItem,
  TeacherSchedule,
  TeacherStudentRow,
  UpdateModuleRequest,
  CourseMarks,
  CreateAssignmentRequest,
  GradeSubmissionRequest,
  LabCorrectionRequest,
  LabVerifyRequest,
  ReturnSubmissionRequest,
  ReviewLabDetail,
  ReviewQueue,
  ReviewSubmissionDetail,
  SaveMarksRequest,
  TeacherAssignments,
  TeacherCourseItem,
} from '@ailab/contracts';
import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from './api';

const T = ['teacher'] as const;

export const teacherQueries = {
  archivedClasses: () =>
    queryOptions({
      queryKey: [...T, 'classes-archived'],
      queryFn: () => api<ArchivedClassItem[]>('/teacher/classes/archived'),
    }),
  classOptions: () =>
    queryOptions({
      queryKey: [...T, 'class-options'],
      queryFn: () => api<ClassOptions>('/teacher/class-options'),
      staleTime: 5 * 60e3,
    }),
  candidates: (courseId: string, q: string) =>
    queryOptions({
      queryKey: [...T, 'candidates', courseId, q],
      queryFn: () =>
        api<EnrolCandidates>(`/teacher/classes/${courseId}/candidates?q=${encodeURIComponent(q)}`),
    }),
  resource: (id: string) =>
    queryOptions({
      queryKey: [...T, 'resource', id],
      queryFn: () => api<TeacherResource>(`/teacher/resources/${id}`),
    }),
  experiment: (id: string) =>
    queryOptions({
      queryKey: [...T, 'experiment', id],
      queryFn: () => api<TeacherExperiment>(`/teacher/experiments/${id}`),
    }),
  paper: (id: string) =>
    queryOptions({
      queryKey: [...T, 'paper', id],
      queryFn: () => api<TeacherPaper>(`/teacher/papers/${id}`),
    }),
  assignments: () =>
    queryOptions({
      queryKey: [...T, 'assignments'],
      queryFn: () => api<TeacherAssignments>('/teacher/assignments'),
    }),
  courses: () =>
    queryOptions({
      queryKey: [...T, 'courses'],
      queryFn: () => api<TeacherCourseItem[]>('/teacher/courses'),
    }),
  courseMarks: (courseId: string) =>
    queryOptions({
      queryKey: [...T, 'marks', courseId],
      queryFn: () => api<CourseMarks>(`/teacher/courses/${courseId}/marks`),
    }),
  overview: () =>
    queryOptions({
      queryKey: [...T, 'overview'],
      queryFn: () => api<TeacherOverview>('/teacher/overview'),
    }),
  classes: () =>
    queryOptions({
      queryKey: [...T, 'classes'],
      queryFn: () => api<TeacherClassItem[]>('/teacher/classes'),
    }),
  class: (id: string) =>
    queryOptions({
      queryKey: [...T, 'class', id],
      queryFn: () => api<ClassOverview>(`/teacher/classes/${id}`),
    }),
  roster: (id: string) =>
    queryOptions({
      queryKey: [...T, 'class', id, 'students'],
      queryFn: () => api<ClassRoster>(`/teacher/classes/${id}/students`),
    }),
  content: (id: string) =>
    queryOptions({
      queryKey: [...T, 'class', id, 'content'],
      queryFn: () => api<ClassContent>(`/teacher/classes/${id}/content`),
    }),
  lab: (id: string) =>
    queryOptions({
      queryKey: [...T, 'class', id, 'lab'],
      queryFn: () => api<ClassLabItem[]>(`/teacher/classes/${id}/lab`),
    }),
  announcements: (id: string) =>
    queryOptions({
      queryKey: [...T, 'class', id, 'announcements'],
      queryFn: () =>
        api<{
          canPost: boolean;
          items: {
            id: string;
            title: string;
            body: string;
            publishedAt: string;
            editedAt: string | null;
            author: { id: string; fullName: string };
          }[];
        }>(`/teacher/classes/${id}/announcements`),
    }),
  papers: (id: string) =>
    queryOptions({
      queryKey: [...T, 'class', id, 'papers'],
      queryFn: () =>
        api<{ canEdit: boolean; items: TeacherPaperItem[] }>(`/teacher/classes/${id}/papers`),
    }),
  session: (id: string) =>
    queryOptions({
      queryKey: [...T, 'session', id],
      queryFn: () => api<SessionDetail>(`/teacher/sessions/${id}`),
    }),
  schedule: (from: string, to: string) =>
    queryOptions({
      queryKey: [...T, 'schedule', from, to],
      queryFn: () =>
        api<TeacherSchedule>(
          `/teacher/schedule?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`,
        ),
    }),
  students: () =>
    queryOptions({
      queryKey: [...T, 'students'],
      queryFn: () => api<TeacherStudentRow[]>('/teacher/students'),
    }),
  gradebook: () =>
    queryOptions({
      queryKey: [...T, 'gradebook'],
      queryFn: () => api<GradebookClass[]>('/teacher/gradebook'),
    }),
  review: () =>
    queryOptions({
      queryKey: [...T, 'review'],
      queryFn: () => api<ReviewQueue>('/teacher/review'),
    }),
  reviewSubmission: (id: string) =>
    queryOptions({
      queryKey: [...T, 'review', 'submission', id],
      queryFn: () => api<ReviewSubmissionDetail>(`/teacher/review/submissions/${id}`),
    }),
  reviewLab: (id: string) =>
    queryOptions({
      queryKey: [...T, 'review', 'lab', id],
      queryFn: () => api<ReviewLabDetail>(`/teacher/review/lab/${id}`),
    }),
};

export function useCreateAssignment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateAssignmentRequest) =>
      api<{ id: string }>('/teacher/assignments', { method: 'POST', body }),
    onSuccess: () => qc.invalidateQueries({ queryKey: T }),
  });
}

/** Saves changed marks; the response is the class table, recalculated. */
export function useSaveMarks(courseId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: SaveMarksRequest) =>
      api<CourseMarks>(`/teacher/courses/${courseId}/marks`, { method: 'PUT', body }),
    onSuccess: (data) => qc.setQueryData(teacherQueries.courseMarks(courseId).queryKey, data),
  });
}

/* ───────────── Review ───────────── */

/** A review action; afterwards the queue, the item and the assignment counts refresh. */
function useReviewAction<B>(path: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: B) => api<{ status: string }>(path, { method: 'POST', body }),
    onSuccess: () => qc.invalidateQueries({ queryKey: T }),
  });
}

export const useGradeSubmission = (id: string) =>
  useReviewAction<GradeSubmissionRequest>(`/teacher/review/submissions/${id}/grade`);
export const useReturnSubmission = (id: string) =>
  useReviewAction<ReturnSubmissionRequest>(`/teacher/review/submissions/${id}/return`);
export const useLabCorrection = (id: string) =>
  useReviewAction<LabCorrectionRequest>(`/teacher/review/lab/${id}/correction`);
export const useLabVerify = (id: string) =>
  useReviewAction<LabVerifyRequest>(`/teacher/review/lab/${id}/verify`);

export function useReleaseGrades() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (submissionIds: string[]) =>
      api<{ released: number }>('/teacher/review/release', {
        method: 'POST',
        body: { submissionIds },
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: T }),
  });
}

/* ───────────── Workspace ───────────── */

/** Any change in the workspace refreshes every teacher view (they are cheap and few). */
function useTeacherMutation<B, R = { id: string }>(
  request: (body: B) => { path: string; method: 'POST' | 'PATCH' | 'PUT' },
) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: B) => {
      const r = request(body);
      return api<R>(r.path, { method: r.method, body });
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: T }),
  });
}

export const useCreateModule = (courseId: string) =>
  useTeacherMutation<CreateModuleRequest>(() => ({
    path: `/teacher/classes/${courseId}/modules`,
    method: 'POST',
  }));

export function useUpdateModule() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: UpdateModuleRequest & { id: string }) =>
      api(`/teacher/modules/${id}`, { method: 'PATCH', body }),
    onSuccess: () => qc.invalidateQueries({ queryKey: T }),
  });
}

export function useSetActivityStatus() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, status }: { id: string; status: ContentStatus }) =>
      api(`/teacher/activities/${id}`, { method: 'PATCH', body: { status } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: T }),
  });
}

export const useCreateResource = (courseId: string) =>
  useTeacherMutation<CreateResourceRequest>(() => ({
    path: `/teacher/classes/${courseId}/resources`,
    method: 'POST',
  }));

export const useCreateExperiment = (courseId: string) =>
  useTeacherMutation<CreateExperimentRequest, { id: string; number: number }>(() => ({
    path: `/teacher/classes/${courseId}/experiments`,
    method: 'POST',
  }));

export const useAnnounce = (courseId: string) =>
  useTeacherMutation<CreateAnnouncementRequest>(() => ({
    path: `/teacher/classes/${courseId}/announcements`,
    method: 'POST',
  }));

export const useCreatePaper = (courseId: string) =>
  useTeacherMutation<CreatePaperRequest>(() => ({
    path: `/teacher/classes/${courseId}/papers`,
    method: 'POST',
  }));

export function useSetPaperStatus() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, status }: { id: string; status: ContentStatus }) =>
      api(`/teacher/papers/${id}`, { method: 'PATCH', body: { status } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: T }),
  });
}

export const useCreateSession = (courseId: string) =>
  useTeacherMutation<CreateSessionRequest>(() => ({
    path: `/teacher/classes/${courseId}/sessions`,
    method: 'POST',
  }));

export const useSaveAttendance = (sessionId: string) =>
  useTeacherMutation<SaveAttendanceRequest, { takenAt: string; changed: number; warned: number }>(
    () => ({ path: `/teacher/sessions/${sessionId}/attendance`, method: 'PUT' }),
  );

/* ───────────── Running a class ───────────── */

/** A teacher action; afterwards every teacher view refreshes. */
function useTeacherAction<V, R = { id: string }>(fn: (v: V) => Promise<R>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => qc.invalidateQueries({ queryKey: T }),
  });
}

export const useCreateClass = () =>
  useTeacherAction((body: CreateClassRequest) =>
    api<{ id: string }>('/teacher/classes', { method: 'POST', body }),
  );

export const useUpdateClass = (courseId: string) =>
  useTeacherAction((body: UpdateClassRequest) =>
    api<{ id: string }>(`/teacher/classes/${courseId}`, { method: 'PATCH', body }),
  );

export const useEnrol = (courseId: string) =>
  useTeacherAction((body: EnrolRequest) =>
    api<{ added: number; alreadyEnrolled: number }>(`/teacher/classes/${courseId}/enrolments`, {
      method: 'POST',
      body,
    }),
  );

export const useUnenrol = (courseId: string) =>
  useTeacherAction((studentId: string) =>
    api<{ removed: number }>(`/teacher/classes/${courseId}/enrolments/${studentId}`, {
      method: 'DELETE',
    }),
  );

export const useDeleteModule = () =>
  useTeacherAction((id: string) =>
    api<{ id: string }>(`/teacher/modules/${id}`, { method: 'DELETE' }),
  );

export const useDeleteActivity = () =>
  useTeacherAction((id: string) =>
    api<{ id: string }>(`/teacher/activities/${id}`, { method: 'DELETE' }),
  );

export const useUpdateResource = () =>
  useTeacherAction(({ id, ...body }: UpdateResourceRequest & { id: string }) =>
    api<{ id: string }>(`/teacher/resources/${id}`, { method: 'PATCH', body }),
  );

export const useUpdateExperiment = (id: string) =>
  useTeacherAction((body: UpdateExperimentRequest) =>
    api<{ id: string }>(`/teacher/experiments/${id}`, { method: 'PUT', body }),
  );

export const useUpdateAssignment = () =>
  useTeacherAction(({ id, ...body }: UpdateAssignmentRequest & { id: string }) =>
    api<{ id: string }>(`/teacher/assignments/${id}`, { method: 'PATCH', body }),
  );

export const useUpdatePaper = () =>
  useTeacherAction(({ id, ...body }: UpdatePaperRequest & { id: string }) =>
    api<{ id: string }>(`/teacher/papers/${id}`, { method: 'PUT', body }),
  );

export const useDeletePaper = () =>
  useTeacherAction((id: string) =>
    api<{ id: string }>(`/teacher/papers/${id}`, { method: 'DELETE' }),
  );

export const useUpdateAnnouncement = () =>
  useTeacherAction(({ id, ...body }: UpdateAnnouncementRequest & { id: string }) =>
    api<{ id: string }>(`/teacher/announcements/${id}`, { method: 'PATCH', body }),
  );

export const useDeleteAnnouncement = () =>
  useTeacherAction((id: string) =>
    api<{ id: string }>(`/teacher/announcements/${id}`, { method: 'DELETE' }),
  );

export const useDeleteSession = () =>
  useTeacherAction((id: string) =>
    api<{ id: string }>(`/teacher/sessions/${id}`, { method: 'DELETE' }),
  );

export const useUpdateSession = () =>
  useTeacherAction(({ id, ...body }: UpdateSessionRequest & { id: string }) =>
    api<{ id: string }>(`/teacher/sessions/${id}`, { method: 'PATCH', body }),
  );

export const useReorderModules = (courseId: string) =>
  useTeacherAction((ids: string[]) =>
    api<{ ids: string[] }>(`/teacher/classes/${courseId}/modules/order`, {
      method: 'PUT',
      body: { ids },
    }),
  );

export const useReorderItems = () =>
  useTeacherAction(({ sectionId, ids }: { sectionId: string; ids: string[] }) =>
    api<{ ids: string[] }>(`/teacher/modules/${sectionId}/order`, { method: 'PUT', body: { ids } }),
  );

export const useMoveActivity = () =>
  useTeacherAction(({ id, sectionId }: { id: string; sectionId: string }) =>
    api<{ id: string }>(`/teacher/activities/${id}/move`, { method: 'POST', body: { sectionId } }),
  );
