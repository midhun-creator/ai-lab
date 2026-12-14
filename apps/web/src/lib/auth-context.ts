import type { LoginRequest, MeResponse, Permission } from '@ailab/contracts';
import { createContext, useContext } from 'react';

export type AuthState =
  | { status: 'loading'; me: null }
  | { status: 'anonymous'; me: null }
  | { status: 'authenticated'; me: MeResponse };

export interface AuthContextValue {
  state: AuthState;
  /**
   * Signs in. `beforeEnter` runs once the credentials are accepted but before the session is
   * committed (which re-runs route guards and leaves /login), so the page can finish its moment.
   */
  login: (body: LoginRequest, opts?: { beforeEnter?: () => Promise<void> }) => Promise<MeResponse>;
  logout: () => Promise<void>;
  reloadMe: () => Promise<void>;
  can: (permission: Permission) => boolean;
  hasRole: (role: MeResponse['roles'][number]['role']) => boolean;
}

/** Kept in its own module so hot reloads of the provider never re-create the context. */
export const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}

/** The signed-in user; only call inside authenticated routes. */
export function useMe() {
  const { state } = useAuth();
  if (state.status !== 'authenticated')
    throw new Error('useMe used outside an authenticated route');
  return state.me;
}
