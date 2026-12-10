import React, { useEffect, useState } from 'react';
import { PaxiLaunchScreen } from './PaxiLaunchScreen';
import { useNavigate } from 'react-router-dom';
import { useAuthStore } from '@stores/authStore';

interface SplashScreenProps {
  onComplete?: () => void;
  duration?: number;
}

export const SplashScreen: React.FC<SplashScreenProps> = ({ onComplete, duration = 3000 }) => {
  const [isVisible, setIsVisible] = useState(true);
  const navigate = useNavigate();
  const authStatus = useAuthStore((state) => state.status);
  const bootstrap = useAuthStore((state) => state.bootstrap);

  useEffect(() => {
    const timer = setTimeout(() => {
      setIsVisible(false);
      // The dedicated /splash route does not provide onComplete. Previously
      // that made the component render null indefinitely, producing a white
      // screen after the preserved splash animation completed.
      if (onComplete) {
        onComplete();
      } else {
        // Never send an unauthenticated visitor to the dashboard's loading
        // shell. The splash is presentation only; auth state chooses the exit.
        navigate(authStatus === 'authenticated' && bootstrap ? '/dashboard' : '/auth', { replace: true });
      }
    }, duration);

    return () => clearTimeout(timer);
  }, [duration, navigate, onComplete, authStatus, bootstrap]);

  if (!isVisible) return null;

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-ink"><PaxiLaunchScreen message="Starting PAXI…" /></div>
  );
};

export default SplashScreen;
