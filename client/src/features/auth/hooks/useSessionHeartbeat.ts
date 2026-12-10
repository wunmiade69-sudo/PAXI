import { useEffect } from 'react';
import { useAuthStore } from '@stores/authStore';
import { touchSession } from '../services/sessionActivityService';

const HEARTBEAT_INTERVAL_MS = 60_000;

/**
 * Keeps user_sessions.last_seen_at fresh for the active session. This is
 * a best-effort "last active" signal, not a reliable logout mechanism -
 * closing the Mini App doesn't reliably fire JS lifecycle events, so a
 * stale last_seen_at (rather than a clean logout_at) is the expected,
 * normal way most sessions end. An explicit sign-out still sets
 * logout_at/status directly (see telegramAuthService.signOut).
 */
export function useSessionHeartbeat(): void {
  const status = useAuthStore((s) => s.status);
  const sessionId = useAuthStore((s) => s.sessionId);

  useEffect(() => {
    if (status !== 'authenticated' || !sessionId) return;

    void touchSession(sessionId);
    const interval = setInterval(() => void touchSession(sessionId), HEARTBEAT_INTERVAL_MS);

    const handleVisibilityChange = (): void => {
      if (document.visibilityState === 'visible') {
        void touchSession(sessionId);
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [status, sessionId]);
}
