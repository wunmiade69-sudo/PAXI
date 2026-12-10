import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ReactQueryDevtools } from '@tanstack/react-query-devtools';
import { useEffect, useMemo, useRef, type JSX, type PropsWithChildren } from 'react';
import { isDevelopment } from '@config/env';
import { useAuthStore } from '@stores/authStore';

/**
 * PAXI - React Query provider.
 *
 * Central place for query/mutation defaults (retries, stale time, etc).
 * Feature-specific query configuration (keys, fetchers) lives inside each
 * feature's Services/hooks, not here.
 */
const createQueryClient = () => new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: 2,
      refetchOnWindowFocus: false,
    },
    mutations: {
      retry: 0,
    },
  },
});

export function QueryProvider({ children }: PropsWithChildren): JSX.Element {
  const status = useAuthStore((state) => state.status);
  const profileId = useAuthStore((state) => state.bootstrap?.profile.id);
  const accountScope = status === 'authenticated' && profileId ? `player:${profileId}` : 'unauthenticated';
  const queryClient = useMemo(createQueryClient, [accountScope]);
  const previousClient = useRef<QueryClient | null>(null);

  useEffect(() => {
    const retired = previousClient.current;
    previousClient.current = queryClient;
    if (retired && retired !== queryClient) {
      // Retirement is tied to a committed account transition, not StrictMode's
      // development effect cleanup. The new keyed subtree has no old observers.
      void retired.cancelQueries();
      retired.clear();
    }
  }, [queryClient]);

  return (
    <QueryClientProvider key={accountScope} client={queryClient}>
      {children}
      {isDevelopment && <ReactQueryDevtools initialIsOpen={false} />}
    </QueryClientProvider>
  );
}
