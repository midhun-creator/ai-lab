import type {
  ForgotPasswordResponse,
  ResetPasswordRequest,
  VerifyResetCodeResponse,
} from '@ailab/contracts';
import { api } from '@/lib/api';

/** Forgot-password API. The reset ticket is only ever held in memory by the page that asked for it. */
export const passwordReset = {
  requestCode: (email: string) =>
    api<ForgotPasswordResponse>('/auth/password/forgot', {
      method: 'POST',
      body: { email },
      noRetry: true,
    }),
  verifyCode: (email: string, code: string) =>
    api<VerifyResetCodeResponse>('/auth/password/verify', {
      method: 'POST',
      body: { email, code },
      noRetry: true,
    }),
  reset: (body: ResetPasswordRequest) =>
    api<void>('/auth/password/reset', { method: 'POST', body, noRetry: true }),
};
