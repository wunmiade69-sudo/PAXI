import { useRef } from 'react';
import type { StageCardModel } from '../stageCatalogue';
import { formatMilestone } from '../stageCatalogue';
import { useCollectStageBadge } from '../hooks/useAchievements';

const STATUS = {
  preview: 'Not published', mismatch: 'Configuration review needed', locked: 'Locked',
  in_progress: 'In progress', verifying: 'Awaiting server confirmation', earned: 'Earned', collected: 'Collected',
} as const;

export function StageAchievementCard({ stage }: { stage: StageCardModel }) {
  const claim = useCollectStageBadge();
  const collecting = useRef(false);
  const earned = stage.state === 'earned' || stage.state === 'collected';
  const preview = stage.state === 'preview' || stage.state === 'mismatch';
  return (
    <li className={`flex min-w-0 flex-col rounded-2xl border p-4 motion-safe:transition-[border-color,background-color,transform] motion-safe:duration-300 ${earned ? 'border-gold/35 bg-gold/5' : 'border-paper/10 bg-surface'}`}>
      <div className="flex items-center gap-3">
        <img src={stage.image} alt="" aria-hidden="true" width={72} height={80} loading="lazy"
          className={`h-20 w-[72px] shrink-0 object-contain motion-safe:transition-all motion-safe:duration-300 ${earned ? '' : 'grayscale opacity-60'}`} />
        <div className="min-w-0">
          <p className="text-xs text-mist">Stage {stage.stage} · {stage.tier}</p>
          <h3 className="mt-1 text-base font-semibold text-paper">{formatMilestone(stage.threshold)} {stage.unit}</h3>
          <p className={`mt-1 text-xs ${earned ? 'text-gold' : 'text-mist'}`}>{STATUS[stage.state]}</p>
        </div>
      </div>
      <p className="mt-3 text-xs text-mist">Recognition badge · no monetary reward</p>
      {!preview && <>
        <p className="mb-2 mt-3 text-sm tabular-nums text-paper">{formatMilestone(stage.value)} / {formatMilestone(stage.threshold)} {stage.unit}</p>
        <progress className="paxi-achievement-progress h-2 w-full overflow-hidden rounded-full" max={100} value={stage.percent}
          aria-label={`${stage.trackTitle}, stage ${stage.stage} progress`}
          aria-valuetext={`${formatMilestone(stage.value)} of ${formatMilestone(stage.threshold)} ${stage.unit}; ${STATUS[stage.state]}`} />
      </>}
      {preview && <p className="mt-3 text-xs leading-relaxed text-mist">{stage.state === 'mismatch'
        ? 'Progress is hidden while the server configuration is reviewed.'
        : 'Stage preview. Progress appears after server publication; this is not an earned badge.'}</p>}
      {stage.state === 'earned' && <button type="button" disabled={claim.isPending}
        className="mt-4 min-h-11 w-full rounded-xl bg-gold px-3 text-sm font-semibold text-ink disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
        aria-label={`Collect ${stage.trackTitle} stage ${stage.stage} badge`}
        onClick={() => {
          if (!stage.achievementId || claim.isPending || collecting.current) return;
          collecting.current = true;
          claim.mutate(stage.achievementId, { onSettled: () => { collecting.current = false; } });
        }}>
        {claim.isPending ? 'Collecting…' : 'Collect badge'}
      </button>}
      {claim.isError && <p role="alert" className="mt-3 text-xs text-danger">{claim.error.message}</p>}
      {claim.isSuccess && <p role="status" className="mt-3 text-xs text-gold">Badge collected. No balance change.</p>}
    </li>
  );
}
