import { useCallback, useEffect, useRef, useState } from 'react';
import { subscribe } from './api';

// In-memory stale-while-revalidate cache, keyed by the caller's cacheKey. A
// page shows the last response for its key instantly (no skeleton when
// navigating back) and refetches in the background. Any data or alert change
// empties it: after an import, every cached view is suspect.
const cache = new Map();
let invalidationRegistered = false;

function registerInvalidation() {
  if (invalidationRegistered || typeof window === 'undefined') return;
  invalidationRegistered = true;
  subscribe(['data', 'alerts'], () => cache.clear());
}

// Runs fetcher({ signal }) whenever deps change.
//
// Returns { data, error, loading, refreshing, reload, setData }:
//   loading    — no data to show yet (render a skeleton)
//   refreshing — showing data while a newer copy loads
//   error      — the last request failed. If data exists it's the previous,
//                still-valid copy, so a failed background refresh never blanks
//                a page that was working.
//   setData    — replace the data locally (and in the cache) after a mutation
//                whose response already contains the new state.
//
// options.cacheKey  — identifies this request's data; include every parameter
//                     the fetcher uses (e.g. `people:${teamId}:${window}`).
// options.refreshOn — event kinds from api.subscribe ('data' | 'alerts') that
//                     should trigger a refetch while mounted.
export function useApi(fetcher, deps, { cacheKey, refreshOn } = {}) {
  registerInvalidation();
  const cached = cacheKey && cache.has(cacheKey) ? cache.get(cacheKey) : null;
  const [state, setState] = useState({ data: cached, error: null, pending: true });
  const [reloadKey, setReloadKey] = useState(0);
  const cacheKeyRef = useRef(cacheKey);
  useEffect(() => {
    cacheKeyRef.current = cacheKey;
  }, [cacheKey]);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const run = useCallback(fetcher, deps);

  useEffect(() => {
    const controller = new AbortController();
    setState((prev) => ({
      // A new key (e.g. another team) must not show the previous key's data.
      data: cacheKey && cache.has(cacheKey) ? cache.get(cacheKey) : cacheKey ? null : prev.data,
      error: null,
      pending: true,
    }));
    run({ signal: controller.signal })
      .then((data) => {
        if (cacheKey) cache.set(cacheKey, data);
        setState({ data, error: null, pending: false });
      })
      .catch((error) => {
        if (error.name === 'AbortError') return;
        setState((prev) => ({ data: prev.data, error, pending: false }));
      });
    return () => controller.abort();
  }, [run, reloadKey, cacheKey]);

  const reload = useCallback(() => setReloadKey((k) => k + 1), []);

  const refreshKinds = refreshOn ? [].concat(refreshOn).join(',') : '';
  useEffect(() => {
    if (!refreshKinds) return undefined;
    return subscribe(refreshKinds.split(','), reload);
  }, [refreshKinds, reload]);

  const setData = useCallback((updater) => {
    setState((prev) => {
      const data = typeof updater === 'function' ? updater(prev.data) : updater;
      if (cacheKeyRef.current) cache.set(cacheKeyRef.current, data);
      return { ...prev, data };
    });
  }, []);

  return {
    data: state.data,
    error: state.error,
    loading: state.pending && state.data === null,
    refreshing: state.pending && state.data !== null,
    reload,
    setData,
  };
}
