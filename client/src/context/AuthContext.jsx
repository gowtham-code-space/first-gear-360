import {
  createContext,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { authApi } from '../api/auth.api.js';
import { registerAuthHandlers, setAccessToken } from '../api/axios.js';
import { GOOGLE_OAUTH_URL } from '../api/config.js';

export const AuthContext = createContext(null);

const SESSION_FLAG_KEY = 'fg_session';

function clearLegacyDemoKeys(preserveSessionHint) {
  if (!preserveSessionHint) localStorage.removeItem(SESSION_FLAG_KEY);
  sessionStorage.removeItem('googleSession');
  sessionStorage.removeItem('demoRole');
  sessionStorage.removeItem('pendingPortalGroup');
  sessionStorage.removeItem('pendingAuthMode');
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [status, setStatus] = useState('loading');

  const clearSession = useCallback((preserveSessionHint = false) => {
    clearLegacyDemoKeys(preserveSessionHint);
    setAccessToken(null);
    setUser(null);
    setStatus('unauthenticated');
  }, []);

  const applySession = useCallback(
    (payload) => {
      if (payload?.accessToken && payload?.user) {
        localStorage.setItem(SESSION_FLAG_KEY, '1');
        setAccessToken(payload.accessToken);
        setUser(payload.user);
        setStatus('authenticated');
        return payload.user;
      }
      clearSession();
      return null;
    },
    [clearSession],
  );

  const refreshAuth = useCallback(async () => {
    try {
      const payload = await authApi.refreshSession();
      return applySession(payload);
    } catch (error) {
      clearSession(![401, 403].includes(error.response?.status));
      return null;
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

    if (location.pathname === '/auth/callback') {
      setStatus('loading');
    } else if (localStorage.getItem(SESSION_FLAG_KEY) === '1') {
      refreshAuth();
    } else {
      clearSession();
    }
  }, [refreshAuth, clearSession]);

  const loginWithGoogle = useCallback((portal, mode = 'signin') => {
    const url = new URL(GOOGLE_OAUTH_URL, window.location.origin);
    const params = new URLSearchParams({ mode });
    if (portal) params.set('portal', portal);
    url.search = params.toString();
    window.location.assign(url.toString());
  }, []);

  const loginWithCredentials = useCallback(
    async (credentials) => {
      const payload = await authApi.loginWithPassword(credentials);
      return applySession(payload);
    },
    [applySession],
  );

  const signupWithCredentials = useCallback(
    async (details) => {
      const payload = await authApi.signupWithPassword(details);
      return applySession(payload);
    },
    [applySession],
  );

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
    [user],
  );

  const value = useMemo(
    () => ({
      user,
      status,
      isAuthenticated: status === 'authenticated' && Boolean(user),
      isLoading: status === 'loading',
      loginWithGoogle,
      loginWithCredentials,
      signupWithCredentials,
      logout,
      refreshAuth,
      hasRole,
    }),
    [
      user,
      status,
      loginWithGoogle,
      loginWithCredentials,
      signupWithCredentials,
      logout,
      refreshAuth,
      hasRole,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
