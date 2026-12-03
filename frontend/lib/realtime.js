'use client';

import { useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { getToken, onSessionChange } from './api';

/**
 * One Socket.io connection per signed-in tab, through /api/realtime (same origin, proxied by
 * Next.js -> gateway -> notification-service). Long-polling works everywhere; set
 * NEXT_PUBLIC_REALTIME_URL=http://localhost:4000 to upgrade to WebSockets directly.
 */
const URL_BASE = process.env.NEXT_PUBLIC_REALTIME_URL || undefined;
let socket = null;
let currentToken = null;
const handlers = { notification: new Set(), refresh: new Set() };

function connect(token) {
  if (socket && currentToken === token) return socket;
  socket?.disconnect();
  currentToken = token;
  if (!token) { socket = null; return null; }
  socket = io(URL_BASE, {
    path: '/api/realtime',
    addTrailingSlash: false,
    auth: { token },
    transports: URL_BASE ? ['websocket', 'polling'] : ['polling'],
    reconnectionDelayMax: 10000,
  });
  socket.on('notification', (n) => handlers.notification.forEach((fn) => fn(n)));
  socket.on('refresh', (r) => handlers.refresh.forEach((fn) => fn(r)));
  return socket;
}

if (typeof window !== 'undefined') {
  onSessionChange((_user, token) => connect(token));
}

export function ensureRealtime() {
  return connect(getToken());
}

/** Call `cb` whenever the server says a topic changed (e.g. 'appointments', 'labtests'). */
export function useLiveRefresh(topic, cb) {
  const ref = useRef(cb);
  ref.current = cb;
  useEffect(() => {
    ensureRealtime();
    let t = null;
    const fn = (r) => {
      if (r.topic !== topic) return;
      clearTimeout(t);
      t = setTimeout(() => ref.current?.(r), 250); // debounce bursts
    };
    handlers.refresh.add(fn);
    return () => { handlers.refresh.delete(fn); clearTimeout(t); };
  }, [topic]);
}

export function useNotificationStream(cb) {
  const ref = useRef(cb);
  ref.current = cb;
  useEffect(() => {
    ensureRealtime();
    const fn = (n) => ref.current?.(n);
    handlers.notification.add(fn);
    return () => handlers.notification.delete(fn);
  }, []);
}

/** Public token-display feed (no login). */
export function useQueueDisplay(tenant) {
  const [state, setState] = useState({ queue: null, at: null, connected: false });
  useEffect(() => {
    const s = io(`${URL_BASE || ''}/display`, { path: '/api/realtime', addTrailingSlash: false, query: { tenant }, transports: URL_BASE ? ['websocket', 'polling'] : ['polling'] });
    s.on('connect', () => setState((x) => ({ ...x, connected: true })));
    s.on('disconnect', () => setState((x) => ({ ...x, connected: false })));
    s.on('queue', (d) => setState({ queue: d.queue, at: d.at, connected: true }));
    return () => s.disconnect();
  }, [tenant]);
  return state;
}
