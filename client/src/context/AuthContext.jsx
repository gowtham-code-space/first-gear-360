import { createContext, useCallback, useEffect, useMemo, useState } from 'react';
import { authApi } from '../api/auth.api.js';
import { registerAuthHandlers, setAccessToken } from '../api/axios.js';
import { GOOGLE_OAUTH_URL } from '../api/config.js';

export const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [status, setStatus] = useState('loading');

  const clearSession = useCallback(() => {
    setAccessToken(null);
    setUser(null);
    setStatus('unauthenticated');
  }, []);

  const applySession = useCallback((payload) => {
    if (payload?.accessToken && payload?.user) {
      setAccessToken(payload.accessToken);
      setUser(payload.user);
      setStatus('authenticated');
      return true;
    }
    clearSession();
    return false;
  }, [clearSession]);

  const refreshAuth = useCallback(async () => {
    try {
      const payload = await authApi.refreshSession();
      return applySession(payload);
    } catch (_error) {
      clearSession();
      return false;
    }
  }, [applySession, clearSession]);

  useEffect(() => {
    registerAuthHandlers({
      onTokenRefreshed: (payload) => {
        if (payload?.user) {
          setUser(payload.user);
          setStatus('authenticated');
        }
      },
      onAuthFailure: () => {
        clearSession();
      },
    });

    let active = true;
    authApi
      .refreshSession()
      .then((payload) => {
        if (!active) return;
        applySession(payload);
      })
      .catch(() => {
        if (!active) return;
        clearSession();
      });

    return () => {
      active = false;
    };
  }, [applySession, clearSession]);

  const loginWithGoogle = useCallback(() => {
    window.location.assign(GOOGLE_OAUTH_URL);
  }, []);

  const logout = useCallback(async () => {
    try {
      await authApi.logoutSession();
    } finally {
      clearSession();
    }
  }, [clearSession]);

  const hasRole = useCallback(
    (...allowedRoles) => {
      if (!user) return false;
      if (allowedRoles.length === 0) return true;
      return allowedRoles.includes(user.role);
    },
    [user]
  );

  const value = useMemo(
    () => ({
      user,
      status,
      isAuthenticated: status === 'authenticated' && Boolean(user),
      isLoading: status === 'loading',
      loginWithGoogle,
      logout,
      refreshAuth,
      hasRole,
    }),
    [user, status, loginWithGoogle, logout, refreshAuth, hasRole]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
