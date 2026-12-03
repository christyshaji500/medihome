'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api';

/** Fetch data from the gateway and keep it fresh with reload(). */
export function useApi(path, query) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const key = JSON.stringify([path, query]);
  const latest = useRef(key);

  const load = useCallback(async () => {
    if (!path) return;
    latest.current = key;
    setLoading(true);
    try {
      const result = await api(path, { query });
      if (latest.current === key) { setData(result); setError(null); }
    } catch (err) {
      if (latest.current === key) setError(err);
    } finally {
      if (latest.current === key) setLoading(false);
    }
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { load(); }, [load]);
  return { data, error, loading, reload: load, setData };
}

/** Debounce a fast-changing value (search boxes). */
export function useDebounced(value, ms = 300) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

/** Simple form state with per-field errors from the API. */
export function useForm(initial) {
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState({});
  const set = (name) => (e) => {
    const v = e?.target ? (e.target.type === 'checkbox' ? e.target.checked : e.target.value) : e;
    setValues((s) => ({ ...s, [name]: v }));
    setErrors((s) => ({ ...s, [name]: undefined }));
  };
  const reset = (next = initial) => { setValues(next); setErrors({}); };
  return { values, setValues, errors, setErrors, set, reset };
}
