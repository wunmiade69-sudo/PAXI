import { useEffect, useRef, useState, type PropsWithChildren } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuthStore } from '@stores/authStore';
import { unavailablePageResources } from '../utils/bootstrapAvailability';

function UnavailableBootstrap({ resources }: { resources: string[] }) {
  const refresh = useAuthStore((state) => state.refreshBootstrap);
  const [loading, setLoading] = useState(false);
  const [retried, setRetried] = useState(false);
  const busy = useRef(false);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const retry = async () => {
    if (busy.current) return;
    busy.current = true;
    setLoading(true);
    try {
      await refresh();
    } catch {
      // Never display backend details; the unavailable marker remains authoritative.
    } finally {
      if (mounted.current) {
        busy.current = false;
        setLoading(false);
        setRetried(true);
      }
    }
  };

  return (
    <section className="mx-auto max-w-lg px-4 py-8" role="status" aria-live="polite">
      <h1 className="text-lg font-semibold text-paper">Page data is unavailable</h1>
      <p className="mt-2 text-sm text-mist">We could not confirm the data this page needs. Your account is still signed in; you can use the navigation below.</p>
      <p className="mt-2 text-sm text-mist">{resources.join(', ')}</p>
      {retried && <p className="mt-2 text-sm text-mist">Some data is still unavailable. Please try again later.</p>}
      <button type="button" disabled={loading} onClick={() => void retry()} className="mt-4 min-h-11 rounded-full border border-paper/15 px-5 py-2 text-sm text-paper disabled:opacity-50">
        {loading ? 'Retrying…' : 'Retry page data'}
      </button>
    </section>
  );
}

export function BootstrapDataGate({ children }: PropsWithChildren) {
  const { pathname } = useLocation();
  const bootstrap = useAuthStore((state) => state.bootstrap);
  const resources = unavailablePageResources(pathname, bootstrap);
  if (!resources.length) return <>{children}</>;
  return <UnavailableBootstrap key={`${bootstrap?.profile.id}:${pathname}`} resources={resources.map((resource) => ({
    wallet: 'Wallet balances', xp: 'Level and XP', vip: 'VIP status', inventory: 'Inventory', season: 'Season',
    miningSession: 'Mining session', checkinToday: 'Check-in status', dailyTasks: 'Daily tasks', adEvents: 'Ad activity',
  })[resource])} />;
}
