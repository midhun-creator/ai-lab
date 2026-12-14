import type { LoginRequest, LoginResponse, MeResponse } from '@ailab/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useCallback, useEffect, useMemo, useState } from 'react';
import { api, refreshAccessToken, tokens } from './api';
import { AuthContext, type AuthContextValue, type AuthState } from './auth-context';

/** Tabs tell each other about sign-out so every open tab leaves immediately. */
const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('ailab-auth') : null;

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ status: 'loading', me: null });
  const queryClient = useQueryClient();

  const endSession = useCallback(() => {
    tokens.set(null);
    queryClient.clear();
    setState({ status: 'anonymous', me: null });
  }, [queryClient]);

  // Restore the session from the refresh cookie on first load.
  useEffect(() => {
    tokens.onSessionEnded(endSession);
    let cancelled = false;
    (async () => {
      if (await refreshAccessToken()) {
        try {
          const me = await api<MeResponse>('/me');
          if (!cancelled) setState({ status: 'authenticated', me });
          return;
        } catch {
          /* fall through to anonymous */
        }
      }
      if (!cancelled) setState({ status: 'anonymous', me: null });
    })();
    const onMessage = (e: MessageEvent) => {
      if (e.data === 'logout') endSession();
    };
    channel?.addEventListener('message', onMessage);
    return () => {
      cancelled = true;
      channel?.removeEventListener('message', onMessage);
    };
  }, [endSession]);

  const login = useCallback(
    async (body: LoginRequest, opts?: { beforeEnter?: () => Promise<void> }) => {
      const res = await api<LoginResponse>('/auth/login', { method: 'POST', body, noRetry: true });
      tokens.set(res.accessToken);
      // Presentation only: whatever happens in it, the user is signed in.
      await opts?.beforeEnter?.().catch(() => undefined);
      setState({ status: 'authenticated', me: res.me });
      return res.me;
    },
    [],
  );

  const logout = useCallback(async () => {
    try {
      await api('/auth/logout', { method: 'POST', noRetry: true });
    } finally {
      channel?.postMessage('logout');
      endSession();
    }
  }, [endSession]);

  const reloadMe = useCallback(async () => {
    const me = await api<MeResponse>('/me');
    setState({ status: 'authenticated', me });
  }, []);

  const value = useMemo<AuthContextValue>(() => {
    const perms = new Set(state.me?.permissions ?? []);
    return {
      state,
      login,
      logout,
      reloadMe,
      can: (p) => perms.has(p),
      hasRole: (role) => state.me?.roles.some((r) => r.role === role) ?? false,
    };
  }, [state, login, logout, reloadMe]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
