import { useEffect, useState } from 'react';

interface CountdownResult {
  remainingMs: number;
  isFinished: boolean;
}

/**
 * Ticks once per second and reports the remaining time until `targetIso`.
 * This is a UI convenience only - the server (claim_mining_session) is
 * always the actual authority on whether a session has finished; this
 * hook just decides when to enable the "Claim" button optimistically.
 */
export function useCountdown(targetIso: string | null): CountdownResult {
  const target = targetIso ? new Date(targetIso).getTime() : null;
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (target === null) return;

    const interval = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(interval);
  }, [target]);

  if (target === null) {
    return { remainingMs: 0, isFinished: true };
  }

  const remainingMs = Math.max(0, target - now);
  return { remainingMs, isFinished: remainingMs === 0 };
}
