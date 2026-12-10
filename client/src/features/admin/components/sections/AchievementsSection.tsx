import { useQuery } from '@tanstack/react-query';
import { useAdminStore } from '@stores/adminStore';
import { STAGE_CATALOGUE, STAGE_TRACKS, formatMilestone } from '@/features/achievements/stageCatalogue';
import { getAdminAchievementOverview } from '../../services/adminAchievementService';

export default function AchievementsSection() {
  const sessionToken = useAdminStore(state => state.sessionToken);
  const hasPermission = useAdminStore(state => state.hasPermission);
  const canView = hasPermission('settings', 'view');
  const query = useQuery({
    queryKey: ['admin-achievements', sessionToken],
    queryFn: () => getAdminAchievementOverview(sessionToken!),
    enabled: Boolean(sessionToken) && canView,
    retry: false, staleTime: 60_000, refetchOnWindowFocus: false, refetchOnReconnect: false,
  });
  if (!canView || !sessionToken) return <p className="p-4 text-sm text-mist">Settings view permission and an active administrator session are required.</p>;
  return <section className="min-w-0 space-y-6 p-4 sm:p-6" aria-labelledby="admin-achievements-title">
    <header>
      <p className="text-xs font-semibold uppercase tracking-widest text-gold">Read-only programme review</p>
      <h1 id="admin-achievements-title" className="mt-1 font-display text-2xl font-semibold text-paper">Achievement stages</h1>
      <p className="mt-2 text-sm leading-relaxed text-mist">Review thresholds, artwork and publication status without touching player progress or balances.</p>
    </header>
    <div className="rounded-2xl border border-gold/25 bg-gold/5 p-4">
      <h2 className="text-base font-semibold text-paper">12 recognition badges · 3 progression tracks</h2>
      <p className="mt-2 text-sm leading-relaxed text-mist">No new payouts, reward pools or purchases. Existing achievements and their rewards stay separate. There is no manual unlock or counter override here.</p>
      <p className="mt-3 text-xs text-mist" role="status">{query.isFetching ? 'Checking server catalogue…'
        : query.isError ? 'Server overview unavailable or rollout disabled. Designs below are previews, not confirmed live settings. No player totals are assumed.'
          : query.data ? `Server overview checked ${new Date(query.data.generatedAt).toLocaleString()}. Counts reflect recorded board unlocks, not every eligible player.` : 'Server overview has not been loaded.'}</p>
      <button type="button" disabled={query.isFetching} onClick={() => { void query.refetch(); }}
        className="mt-3 min-h-11 rounded-xl border border-gold/30 px-4 text-sm font-semibold text-gold disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-gold">Refresh overview</button>
    </div>
    {STAGE_TRACKS.map(track => <section key={track.id} className="space-y-3" aria-labelledby={`admin-track-${track.id}`}>
      <h2 id={`admin-track-${track.id}`} className="font-display text-lg font-semibold text-paper">{track.title}</h2>
      <p className="text-sm leading-relaxed text-mist">{track.description}</p>
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {STAGE_CATALOGUE.filter(stage => stage.trackId === track.id).map(stage => {
          const records = !query.isError ? query.data?.stages.filter(item => item.code === stage.code) ?? [] : [];
          const record = records[0];
          const valid = records.length === 1 && record?.requirementType === stage.requirementType
            && Number(record.requirementValue) === stage.threshold && record.hasReward === false;
          return <li key={stage.code} className="min-w-0 rounded-2xl border border-paper/10 bg-surface p-4">
            <div className="flex items-center gap-3">
              <img src={stage.image} width={56} height={64} alt="" aria-hidden="true" className="h-16 w-14 shrink-0" loading="lazy" />
              <div className="min-w-0"><p className="text-xs text-mist">Stage {stage.stage} · {stage.tier}</p>
                <h3 className="mt-1 text-sm font-semibold text-paper">{formatMilestone(stage.threshold)} {stage.unit}</h3></div>
            </div>
            <p className="mt-3 text-xs text-gold">{query.isError || !query.data ? 'Design preview' : !record ? 'Not installed' : !valid ? 'Configuration review needed' : record.active ? 'Published' : 'Unpublished'}</p>
            {valid && <p className="mt-2 text-xs tabular-nums text-mist">{record.earnedCount} earned · {record.collectedCount} collected</p>}
            <p className="mt-2 text-xs text-mist">Recognition only · no monetary reward</p>
          </li>;
        })}
      </ul>
    </section>)}
    <section className="rounded-2xl border border-paper/10 bg-surface p-4" aria-labelledby="achievement-operations">
      <h2 id="achievement-operations" className="text-base font-semibold text-paper">Support and safe operation</h2>
      <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-relaxed text-mist">
        <li>Tasks: review the existing task evidence queue. Pending or rejected evidence is not a completion.</li>
        <li>PTS: check a successfully claimed points-currency session, not a wallet balance, timer, PAXI or USDT amount.</li>
        <li>Ask the player to refresh the board after a confirmed action. Historical recorded completions count; collecting a badge does not reset progress.</li>
        <li>Publication needs separate owner approval and staging acceptance. Disabling refresh stops reconciliation; it does not erase earned badges.</li>
        <li>Threshold or reward changes require a separately reviewed catalogue version, not edits to earned-stage definitions.</li>
      </ul>
    </section>
  </section>;
}
