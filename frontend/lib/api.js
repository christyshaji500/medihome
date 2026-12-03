'use client';

/**
 * API client.
 * - Access token lives only in memory (never localStorage → not readable by injected scripts).
 * - Refresh token is an httpOnly cookie set by the auth service; we never touch it in JS.
 * - On a 401 we refresh once (single-flight, so 5 parallel requests trigger 1 refresh) and retry.
 */
let accessToken = null;
let refreshPromise = null;
const listeners = new Set();

export class ApiError extends Error {
  constructor(message, status, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

export const getToken = () => accessToken;
export function setSession(token, user) {
  accessToken = token;
  listeners.forEach((fn) => fn(user ?? null, token ?? null));
}

/** Read the claims inside the access token (role, tenant, permissions). Not a security check. */
export function tokenClaims(token = accessToken) {
  try {
    const part = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(decodeURIComponent(escape(atob(part))));
  } catch {
    return {};
  }
}

/** Fetch a binary file (PDF) with the access token and open it in a new tab. */
export async function openPdf(path, { download = false, filename = 'document.pdf' } = {}) {
  const win = download ? null : window.open('', '_blank');
  const doFetch = () => fetch(`/api${path}`, { credentials: 'include', headers: accessToken ? { authorization: `Bearer ${accessToken}` } : {} });
  let res = await doFetch();
  if (res.status === 401) { await refreshSession(); res = await doFetch(); }
  if (!res.ok) {
    win?.close();
    const json = await res.json().catch(() => ({}));
    throw new ApiError(json.message || 'Could not open the document', res.status);
  }
  const url = URL.createObjectURL(await res.blob());
  if (download) {
    const a = document.createElement('a');
    a.href = url; a.download = filename; a.click();
  } else if (win) win.location.href = url;
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

/** Read a File as base64 (for uploads through the gateway). */
export const fileToBase64 = (file) => new Promise((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(String(r.result));
  r.onerror = reject;
  r.readAsDataURL(file);
});
export function onSessionChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function refreshSession() {
  if (!refreshPromise) {
    refreshPromise = fetch('/api/auth/refresh', { method: 'POST', credentials: 'include' })
      .then(async (res) => {
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new ApiError(json.message || 'Session expired', res.status);
        setSession(json.data.token, json.data.user);
        return json.data;
      })
      .catch((err) => {
        setSession(null, null);
        throw err;
      })
      .finally(() => {
        refreshPromise = null;
      });
  }
  return refreshPromise;
}

export async function api(path, { method = 'GET', body, query, retry = true, full = false } = {}) {
  const qs = query ? `?${new URLSearchParams(Object.entries(query).filter(([, v]) => v !== undefined && v !== '' && v !== null))}` : '';
  const res = await fetch(`/api${path}${qs}`, {
    method,
    credentials: 'include',
    headers: {
      ...(body ? { 'content-type': 'application/json' } : {}),
      ...(accessToken ? { authorization: `Bearer ${accessToken}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });

  if (res.status === 401 && retry && !path.startsWith('/auth/')) {
    const json = await res.clone().json().catch(() => ({}));
    if (['TOKEN_EXPIRED', 'NO_TOKEN', 'BAD_TOKEN'].includes(json.code)) {
      await refreshSession();
      return api(path, { method, body, query, retry: false, full });
    }
  }

  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(json.message || `Request failed (${res.status})`, res.status, json.details);
  if (full) return json; // { data, message } — when the server's message matters (e.g. check-in warnings)
  return json.data !== undefined ? json.data : json;
}
