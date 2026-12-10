import { useAuthStore } from '@stores/authStore';

export function useAuth() {
  const status = useAuthStore((s) => s.status);
  const bootstrap = useAuthStore((s) => s.bootstrap);
  const error = useAuthStore((s) => s.error);
  const authenticate = useAuthStore((s) => s.authenticate);
  const retry = useAuthStore((s) => s.retry);

  return {
    status,
    bootstrap,
    error,
    authenticate,
    retry,
    isAuthenticated: status === 'authenticated',
  };
}
