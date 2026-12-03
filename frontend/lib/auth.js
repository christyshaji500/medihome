'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, onSessionChange, refreshSession, setSession, tokenClaims } from './api';

const AuthContext = createContext(null);

/** Merge the API user with claims from the token (permissions, hospital name). */
const withClaims = (user, token) => {
  if (!user) return null;
  const c = tokenClaims(token);
  return { ...user, perms: c.perms || [], tenantName: c.tenantName || null, tenantId: c.tenantId || user.tenantId || null };
};

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const off = onSessionChange((u, token) => setUser(withClaims(u, token)));
    // Restore the session from the httpOnly refresh cookie on first load.
    refreshSession().catch(() => {}).finally(() => setReady(true));
    return off;
  }, []);

  const finish = (data) => {
    setSession(data.token, data.user);
    return data.user;
  };

  /** Returns the user, or { mfaRequired, mfaToken } when a 2FA code is needed. */
  const login = useCallback(async (role, identifier, password) => {
    const body = ['admin', 'platform'].includes(role) ? { username: identifier, password } : { email: identifier, password };
    const data = await api(`/${role}`, { method: 'POST', body, retry: false });
    if (data.mfaRequired) return data;
    return finish(data);
  }, []);

  const verifyMfa = useCallback(async (mfaToken, code) => finish(await api('/auth/mfa/verify', { method: 'POST', body: { mfaToken, code }, retry: false })), []);
  const requestOtp = useCallback((email) => api('/patient/otp/request', { method: 'POST', body: { email }, retry: false }), []);
  const verifyOtp = useCallback(async (email, code) => finish(await api('/patient/otp/verify', { method: 'POST', body: { email, code }, retry: false })), []);
  const register = useCallback(async (form) => finish(await api('/patient/register', { method: 'POST', body: form, retry: false })), []);

  const logout = useCallback(async () => {
    const role = user?.role || 'patient';
    try {
      await api(`/${role}/logout`, { method: 'POST', body: {}, retry: false });
    } finally {
      setSession(null, null);
    }
  }, [user]);

  const reloadUser = useCallback(async () => {
    const data = await refreshSession().catch(() => null);
    return data?.user;
  }, []);

  const value = useMemo(() => ({ user, ready, login, verifyMfa, requestOtp, verifyOtp, logout, register, reloadUser }), [user, ready, login, verifyMfa, requestOtp, verifyOtp, logout, register, reloadUser]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
