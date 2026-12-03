'use client';

import { useEffect } from 'react';

/** Registers /sw.js in production builds only (dev hot-reload and service workers don't mix). */
export default function ServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV === 'production' && 'serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    }
  }, []);
  return null;
}
