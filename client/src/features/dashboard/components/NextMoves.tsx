import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useAuthStore } from '@stores/authStore';
import { useTasksByFrequency } from '@/features/tasks/hooks/useTasks';
import { getAchievements } from '@/features/achievements/services/achievementService';
import { getNextMoves } from './nextMoves';

export function NextMoves() {
  const bootstrap = useAuthStore(state => state.bootstrap);
  const status = useAuthStore(state => state.status);
  const ownerId = bootstrap?.profile.id;
  const daily = useTasksByFrequency('daily');
  const weekly = useTasksByFrequency('weekly');
  const community = useTasksByFrequency('one_time');
  // Deliberately read-only. Opening the dashboard must not reconcile/unlock badges.
  const badges = useQuery({
    queryKey: ['achievements', ownerId, 'legacy'],
    queryFn: () => getAchievements(ownerId),
    enabled: status === 'authenticated' && Boolean(ownerId),
    retry: false, refetchOnWindowFocus: false,
  });
  const refreshing = useRef(false);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const [bootstrapPending, setBootstrapPending] = useState(false);
  const [refreshError, setRefreshError] = useState(false);
  const queries = [daily, weekly, community, badges];
  const busy = bootstrapPending || queries.some(query => query.isFetching);
  const refresh = async () => {
    if (refreshing.current || busy) return;
    refreshing.current = true;
    setBootstrapPending(true); setRefreshError(false);
    try {
      await Promise.all([daily.refetch(), weekly.refetch(), community.refetch(), badges.refetch(), useAuthStore.getState().refreshBootstrap()]);
    } catch { if (mounted.current) setRefreshError(true); }
    finally { refreshing.current = false; if (mounted.current) setBootstrapPending(false); }
  };
  if (!bootstrap || status !== 'authenticated') return null;
  // Refetch errors are not confirmed empty values; don't promote cached claim hints.
  const tasks = [daily, weekly, community].flatMap(query => query.isError ? [] : query.data ?? []);
  const moves = getNextMoves(bootstrap, tasks, badges.isError ? [] : badges.data ?? []);
  const unavailable = queries.some(query => query.isError) || refreshError
    || bootstrap.unavailableResources?.some(resource => resource === 'miningSession' || resource === 'checkinToday');
  return (
    <section aria-labelledby="next-moves-heading" className="mb-5 rounded-xl border border-gold/20 bg-surface p-4">
      <div className="flex items-center justify-between gap-3">
        <h2 id="next-moves-heading" className="font-display text-base font-semibold text-paper">Your next move</h2>
        <button type="button" onClick={() => void refresh()} disabled={busy} className="min-h-11 shrink-0 px-2 text-xs font-semibold text-gold disabled:opacity-60">{busy ? 'Refreshing…' : 'Refresh suggestions'}</button>
      </div>
      <p className="text-xs leading-5 text-mist">Choose where to go next. Nothing is claimed automatically.</p>
      <p role="status" className="mt-2 text-xs leading-5 text-mist">{unavailable ? 'Some activity could not be refreshed. Unavailable records are not treated as zero or completed.' : busy ? 'Loading your recorded activity…' : 'Suggestions use the latest loaded account records; final checks happen on the server.'}</p>
      <ul className="mt-3 divide-y divide-paper/10">
        {moves.map(move => <li key={move.id} className="py-3 first:pt-0 last:pb-0">
          <Link to={move.destination} className="block rounded-lg py-1">
            <span className="block text-sm font-medium text-paper">{move.title}</span>
            <span className="mt-1 block break-words text-xs leading-5 text-mist">{move.reason}</span>
            <span className="mt-2 block text-xs font-semibold text-gold">{move.action}</span>
          </Link>
        </li>)}
      </ul>
    </section>
  );
}
