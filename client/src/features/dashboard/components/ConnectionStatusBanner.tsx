import React, { useEffect, useState } from 'react';

export const ConnectionStatusBanner: React.FC = () => {
  const [isOffline, setIsOffline] = useState(() => typeof navigator !== 'undefined' && !navigator.onLine);
  const [wasOffline, setWasOffline] = useState(false);

  useEffect(() => {
    const handleOffline = () => {
      setIsOffline(true);
      setWasOffline(true);
    };
    const handleOnline = () => setIsOffline(false);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);
    return () => {
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
    };
  }, []);

  useEffect(() => {
    if (isOffline || !wasOffline) return;
    const timer = window.setTimeout(() => setWasOffline(false), 3500);
    return () => window.clearTimeout(timer);
  }, [isOffline, wasOffline]);

  if (!isOffline && !wasOffline) return null;

  return (
    <div
      className={`mb-5 rounded-2xl border px-4 py-3 text-sm ${isOffline ? 'border-warning/35 bg-warning/10 text-warning' : 'border-success/35 bg-success/10 text-success'}`}
      role="status"
      aria-live="polite"
    >
      <p className="font-semibold">{isOffline ? 'You are offline' : 'Connection restored'}</p>
      <p className="mt-1 text-xs opacity-90">
        {isOffline ? 'Your balance and rewards are safe. Reconnect before claiming or submitting an action.' : 'You can continue using live PAXI features.'}
      </p>
    </div>
  );
};
