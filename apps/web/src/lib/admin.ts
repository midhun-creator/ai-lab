import type {
  AdminAccess,
  AdminCourseDetail,
  AdminCourseRow,
  AdminDepartmentDetail,
  AdminDepartmentItem,
  AdminExport,
  AdminInstitution,
  AdminOverview,
  AdminRecovery,
  AdminStructure,
  AdminUserDetail,
  AdminUserPage,
  AuditPage,
  AuditQuery,
  BackupList,
  CleanupResult,
  StorageInfo,
  SystemErrorItem,
  SystemHealth,
  TeacherWorkloadRow,
  UserListQuery,
} from '@ailab/contracts';
import { keepPreviousData, queryOptions, useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from '@/components/ui/toast';
import { api, ApiError } from './api';
import { useAuth } from './auth-context';

/** The admin console (docs/admin.md). Every query key starts with 'admin'. */

const K = ['admin'] as const;

function qs(params: object) {
  const s = new URLSearchParams();
  for (const [k, v] of Object.entries(params))
    if (v !== undefined && v !== null && v !== '') s.set(k, String(v));
  const out = s.toString();
  return out ? `?${out}` : '';
}

export const adminQueries = {
  overview: () =>
    queryOptions({
      queryKey: [...K, 'overview'],
      queryFn: () => api<AdminOverview>('/admin/overview'),
    }),
  institution: () =>
    queryOptions({
      queryKey: [...K, 'institution'],
      queryFn: () => api<AdminInstitution>('/admin/institution'),
    }),
  departments: () =>
    queryOptions({
      queryKey: [...K, 'departments'],
      queryFn: () => api<AdminDepartmentItem[]>('/admin/departments'),
    }),
  department: (id: string) =>
    queryOptions({
      queryKey: [...K, 'departments', id],
      queryFn: () => api<AdminDepartmentDetail>(`/admin/departments/${id}`),
    }),
  structure: () =>
    queryOptions({
      queryKey: [...K, 'structure'],
      queryFn: () => api<AdminStructure>('/admin/structure'),
    }),
  users: (q: UserListQuery) =>
    queryOptions({
      queryKey: [...K, 'users', q],
      queryFn: () => api<AdminUserPage>(`/admin/users${qs(q)}`),
      placeholderData: keepPreviousData,
    }),
  user: (id: string) =>
    queryOptions({
      queryKey: [...K, 'user', id],
      queryFn: () => api<AdminUserDetail>(`/admin/users/${id}`),
    }),
  courses: (q: {
    semesterId?: string;
    departmentId?: string;
    status?: string;
    q?: string;
    unstaffed?: string;
  }) =>
    queryOptions({
      queryKey: [...K, 'courses', q],
      queryFn: () => api<AdminCourseRow[]>(`/admin/courses${qs(q)}`),
      placeholderData: keepPreviousData,
    }),
  course: (id: string) =>
    queryOptions({
      queryKey: [...K, 'course', id],
      queryFn: () => api<AdminCourseDetail>(`/admin/courses/${id}`),
    }),
  workload: () =>
    queryOptions({
      queryKey: [...K, 'workload'],
      queryFn: () => api<TeacherWorkloadRow[]>('/admin/workload'),
    }),
  access: () =>
    queryOptions({ queryKey: [...K, 'access'], queryFn: () => api<AdminAccess>('/admin/access') }),
  audit: (q: AuditQuery) =>
    queryOptions({
      queryKey: [...K, 'audit', q],
      queryFn: () => api<AuditPage>(`/admin/audit${qs(q)}`),
      placeholderData: keepPreviousData,
    }),
  health: () =>
    queryOptions({
      queryKey: [...K, 'health'],
      queryFn: () => api<SystemHealth>('/admin/system/health'),
      refetchInterval: 30_000,
    }),
  storage: () =>
    queryOptions({
      queryKey: [...K, 'storage'],
      queryFn: () => api<StorageInfo>('/admin/system/storage'),
    }),
  backups: () =>
    queryOptions({
      queryKey: [...K, 'backups'],
      queryFn: () => api<BackupList>('/admin/system/backups'),
    }),
  errors: () =>
    queryOptions({
      queryKey: [...K, 'errors'],
      queryFn: () => api<SystemErrorItem[]>('/admin/system/errors'),
    }),
  retention: () =>
    queryOptions({
      queryKey: [...K, 'retention'],
      queryFn: () => api<CleanupResult>('/admin/system/retention'),
    }),
  recovery: () =>
    queryOptions({
      queryKey: [...K, 'recovery'],
      queryFn: () => api<AdminRecovery>('/admin/system/recovery'),
    }),
};

export const adminApi = {
  get: <T>(path: string) => api<T>(`/admin${path}`),
  post: <T = unknown>(path: string, body: unknown = {}) =>
    api<T>(`/admin${path}`, { method: 'POST', body }),
  put: <T = unknown>(path: string, body: unknown = {}) =>
    api<T>(`/admin${path}`, { method: 'PUT', body }),
  patch: <T = unknown>(path: string, body: unknown = {}) =>
    api<T>(`/admin${path}`, { method: 'PATCH', body }),
  del: <T = unknown>(path: string) => api<T>(`/admin${path}`, { method: 'DELETE' }),
  usersPath: (q: UserListQuery) => `/users/export${qs(q)}`,
  auditPath: (q: AuditQuery) => `/audit/export${qs(q)}`,
};

export function errorText(e: unknown, fallback = "Couldn't save that. Try again.") {
  return e instanceof ApiError ? e.message : fallback;
}

/**
 * A change in the console: shows the result as a toast, refreshes every admin view, and
 * keeps the server's field errors for the form (`errors[path]`).
 */
export function useAdminAction<V, R = unknown>(
  fn: (v: V) => Promise<R>,
  opts: { success?: string | ((r: R, v: V) => string); onDone?: (r: R, v: V) => void } = {},
) {
  const qc = useQueryClient();
  const { reloadMe } = useAuth();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const m = useMutation({
    mutationFn: fn,
    onMutate: () => setErrors({}),
    onSuccess: async (r, v) => {
      const msg = typeof opts.success === 'function' ? opts.success(r, v) : opts.success;
      if (msg) toast.success(msg);
      await qc.invalidateQueries({ queryKey: K });
      opts.onDone?.(r, v);
      // Settings and roles change what the app shows everyone, the admin included.
      void reloadMe();
    },
    onError: (e) => {
      if (e instanceof ApiError && e.fieldErrors.length)
        setErrors(Object.fromEntries(e.fieldErrors.map((f) => [f.path, f.message])));
      toast.error(errorText(e));
    },
  });
  return { ...m, errors, setErrors };
}

/** Saves a CSV the server built (exports are audited there). */
export async function downloadExport(path: string) {
  const r = await api<AdminExport>(`/admin${path}`);
  const url = URL.createObjectURL(new Blob(['﻿', r.csv], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = r.filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast.success(`Exported ${r.rows} row${r.rows === 1 ? '' : 's'}`);
}

/** Admin roles of the person signed in. */
export function useAdminRole() {
  const { hasRole } = useAuth();
  const institution = hasRole('INSTITUTION_ADMIN');
  return {
    institution,
    department: !institution && hasRole('DEPARTMENT_ADMIN'),
    any: institution || hasRole('DEPARTMENT_ADMIN'),
  };
}

export const STATUS_LABEL: Record<string, string> = {
  INVITED: 'Invited',
  ACTIVE: 'Active',
  SUSPENDED: 'Suspended',
  ARCHIVED: 'Archived',
};
export { ROLE_LABEL } from './roles';
export const PERIOD_LABEL: Record<string, string> = {
  PLANNED: 'Planned',
  ACTIVE: 'Active',
  CLOSED: 'Closed',
  ARCHIVED: 'Archived',
};
export const LEVEL_LABEL: Record<string, string> = {
  CERTIFICATE: 'Certificate',
  DIPLOMA: 'Diploma',
  UNDERGRADUATE: 'Degree (UG)',
  POSTGRADUATE: 'Degree (PG)',
};
