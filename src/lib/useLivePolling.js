import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Reusable async background polling hook with:
 * - Zero overlapping in-flight requests
 * - Automatic pause when browser tab is hidden + immediate catch-up on focus
 * - User Pause/Resume toggle and ticking "Updated Xs ago" freshness clock
 */
export function useLivePolling(onTick, { intervalMs = 25000, enabled = true } = {}) {
  const [paused, setPaused] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [lastUpdatedAt, setLastUpdatedAt] = useState(null);
  const [secondsAgo, setSecondsAgo] = useState(null);

  const tickRef = useRef(onTick);
  tickRef.current = onTick;

  const inFlightRef = useRef(false);
  const lastUpdatedRef = useRef(null);

  const markUpdated = useCallback(() => {
    const now = Date.now();
    lastUpdatedRef.current = now;
    setLastUpdatedAt(now);
    setSecondsAgo(0);
  }, []);

  const triggerSync = useCallback(async () => {
    if (inFlightRef.current || typeof tickRef.current !== 'function') return;
    inFlightRef.current = true;
    setIsSyncing(true);
    try {
      const ok = await tickRef.current();
      if (ok !== false) {
        const now = Date.now();
        lastUpdatedRef.current = now;
        setLastUpdatedAt(now);
        setSecondsAgo(0);
      }
    } catch {
      // Silent background sync keeps last good data visible instead of flashing an error screen
    } finally {
      inFlightRef.current = false;
      setIsSyncing(false);
    }
  }, []);

  useEffect(() => {
    if (!enabled || paused) return undefined;
    const id = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      triggerSync();
    }, intervalMs);
    return () => clearInterval(id);
  }, [enabled, paused, intervalMs, triggerSync]);

  useEffect(() => {
    if (!enabled || paused || typeof document === 'undefined') return undefined;
    const handleVisibility = () => {
      if (!document.hidden && lastUpdatedRef.current) {
        const elapsed = Date.now() - lastUpdatedRef.current;
        if (elapsed >= Math.max(8000, intervalMs / 2)) {
          triggerSync();
        }
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, [enabled, paused, intervalMs, triggerSync]);

  useEffect(() => {
    if (!lastUpdatedAt) return undefined;
    const id = setInterval(() => {
      setSecondsAgo(Math.max(0, Math.floor((Date.now() - lastUpdatedAt) / 1000)));
    }, 1000);
    return () => clearInterval(id);
  }, [lastUpdatedAt]);

  return {
    paused,
    setPaused,
    togglePaused: () => setPaused((p) => !p),
    isSyncing,
    lastUpdatedAt,
    secondsAgo,
    markUpdated,
    triggerSync,
  };
}
