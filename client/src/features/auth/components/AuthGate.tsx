/* Telegram-native dark console: defer desktop-only authentication UI until the fallback state requires it. */
import { lazy, Suspense, useEffect, type JSX, type PropsWithChildren } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { useAuthStore } from '@stores/authStore';
import { useAdminStore } from '@stores/adminStore';
import { useSessionHeartbeat } from '../hooks/useSessionHeartbeat';
import { getAuthErrorMessage } from '../utils/getAuthErrorMessage';
import { isAdminPathname } from '../utils/isAdminPathname';
import { AuthLoadingScreen } from './AuthLoadingScreen';
import { AuthErrorScreen } from './AuthErrorScreen';
import { isTelegramMiniAppContext } from '@/lib/telegram/telegramClient';

const AuthenticationPage = lazy(() => import('../pages/AuthenticationPage'));

/**
 * PAXI - Authentication middleware.
 *
 * There is no server-side router in this SPA, so "protecting a route"
 * means gating what gets rendered: nothing behind AuthGate mounts until
 * a verified Telegram session and the user's bootstrap data are ready.
 * Wrap the router with this component (see AppProviders) to protect
 * every route by default.
 *
 * The actual security boundary is enforced twice, independently, on the
 * server: the telegram-auth Edge Function validates the Telegram HMAC
 * signature, and Postgres Row Level Security scopes every subsequent
 * query to the authenticated user. This component only controls the
 * client's *rendering* - it is not itself a security mechanism.
 */
export function AuthGate({ children }: PropsWithChildren): JSX.Element {
  const navigate = useNavigate();
  const location = useLocation();
  const { status, error, authenticate, retry } = useAuth();
  const isAdmin = useAuthStore((s) => s.isAdmin);
  const isAdminMode = useAdminStore((s) => s.isAdminMode);
  // Keep native launches on the Mini App error surface even if the SDK has
  // not restored initData yet. The auth service independently retrieves and
  // validates the raw Telegram payload before any session is created.
  const isMiniApp = isTelegramMiniAppContext();
  const isAdminRoute = isAdminPathname(location.pathname);
  
  useSessionHeartbeat();

  useEffect(() => {
    if (status === 'idle' && !isAdminRoute) {
      void authenticate();
    }
  }, [isAdminRoute, status, authenticate]);

  useEffect(() => {
    if (status === 'authenticated' && !isAdminRoute && location.pathname === '/') {
      navigate('/dashboard');
    }
  }, [status, isAdmin, isAdminMode, isAdminRoute, location.pathname, navigate]);

  // Administrator authentication is a separate session from player Telegram auth.
  // Do not block /admin/* behind the player bootstrap gate.
  if (isAdminRoute) {
    return <>{children}</>;
  }

  if (status === 'error' && !isMiniApp) {
    return (
      <Suspense fallback={<AuthLoadingScreen stage="authenticating" />}>
        <AuthenticationPage />
      </Suspense>
    );
  }

  if (status === 'error') {
    return (
      <AuthErrorScreen
        message={error ? getAuthErrorMessage(error) : 'Something went wrong. Please try again.'}
        onRetry={() => void retry()}
      />
    );
  }

  if (status === 'authenticated') {
    return <>{children}</>;
  }

  return <AuthLoadingScreen stage={status} />;
}
