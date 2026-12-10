import { useEffect, useState } from 'react';

/** One UTC-boundary timer; never retries or claims a reward. */
export function useUtcDay(): string {
  const [day, setDay] = useState(() => new Date().toISOString().slice(0, 10));
  useEffect(() => {
    const now = new Date();
    const midnight = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);
    const update = () => setDay(new Date().toISOString().slice(0, 10));
    const timer = window.setTimeout(update, Math.max(0, midnight - now.getTime()) + 50);
    window.addEventListener('focus', update);
    document.addEventListener('visibilitychange', update);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('focus', update);
      document.removeEventListener('visibilitychange', update);
    };
  }, [day]);
  return day;
}
