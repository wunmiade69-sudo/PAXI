import type { JSX } from 'react';
import type { EquippedAvatarCosmetic } from '@/shared/services/equippedCosmeticService';
import { EquippedIdentityAvatar } from '@/shared/components/common/EquippedIdentityAvatar';
import type { ReferralEntry } from '../services/referralService';

interface Props {
  referrals: ReferralEntry[];
  compact?: boolean;
  maxItems?: number;
  avatars?: Map<string, EquippedAvatarCosmetic>;
}

function RequirementStep({
  number,
  label,
  completed,
}: {
  number: number;
  label: string;
  completed: boolean;
}): JSX.Element {
  return (
    <li className={`flex min-w-0 items-center gap-2 rounded-lg border px-2.5 py-2 ${completed ? 'border-success/25 bg-success/5' : 'border-white/8 bg-ink/45'}`}>
      <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${completed ? 'bg-success/15 text-success' : 'bg-white/8 text-mist'}`} aria-hidden="true">
        {completed ? '✓' : number}
      </span>
      <span className="min-w-0 flex-1 text-xs font-medium text-paper">{label}</span>
      <span className={`shrink-0 text-[10px] font-semibold ${completed ? 'text-success' : 'text-mist'}`}>{completed ? 'Done' : 'Waiting'}</span>
    </li>
  );
}

export function ReferralProgressBoard({ referrals, compact = false, maxItems, avatars }: Props): JSX.Element {
  const visible = typeof maxItems === 'number' ? referrals.slice(0, maxItems) : referrals;

  if (referrals.length === 0) {
    return (
      <div className="rounded-xl border border-white/8 bg-surface/55 px-4 py-5 text-center">
        <p className="text-sm font-semibold text-paper">No invited accounts yet</p>
        <p className="mt-1 text-xs leading-5 text-mist">When a friend joins with your link, their two onboarding requirements will appear here.</p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {visible.map((referral) => {
        const checkinDone = referral.isValidated || referral.dailyCheckinCompleted;
        const miningDone = referral.isValidated || referral.miningClaimCompleted;
        const progress = referral.isValidated ? 2 : Math.min(2, Math.max(referral.qualifyingActivityCount, Number(checkinDone) + Number(miningDone)));
        const isConfirmed = referral.isValidated;
        const bothActionsDone = progress === 2;
        const statusLabel = isConfirmed ? 'Complete' : bothActionsDone ? '2/2 · Verifying' : `${progress}/2 complete`;
        return (
          <article key={referral.id} className="paxi-referral-progress-card min-w-0 overflow-hidden rounded-xl border border-white/8 bg-surface/75 p-3.5 motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-1 motion-safe:duration-300">
            <div className="flex min-w-0 items-start justify-between gap-3">
              <div className="flex min-w-0 items-center gap-2.5">
                <EquippedIdentityAvatar displayName={referral.displayName} cosmetic={avatars?.get(referral.userId)} className="h-9 w-9 shrink-0" />
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-paper">{referral.displayName}</p>
                  <p className="mt-0.5 text-[10px] text-mist">Joined {new Date(referral.joinedAt).toLocaleDateString()}</p>
                </div>
              </div>
              <span className={`shrink-0 rounded-full border px-2 py-1 text-[10px] font-semibold ${isConfirmed ? 'border-success/30 bg-success/10 text-success' : bothActionsDone ? 'border-gold/30 bg-gold/10 text-gold' : 'border-white/10 bg-ink/50 text-mist'}`}>
                {statusLabel}
              </span>
            </div>

            <div className="mt-3 flex items-center justify-between gap-2 text-[10px] font-semibold uppercase tracking-[0.12em]">
              <span className="text-mist">Onboarding progress</span>
              <span className={isConfirmed ? 'text-success' : 'text-gold'}>{progress} of 2 requirements</span>
            </div>
            <div
              className="mt-1.5 h-2 overflow-hidden rounded-full bg-ink/90"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={2}
              aria-valuenow={progress}
              aria-label={`${referral.displayName}: ${progress} of 2 onboarding requirements completed`}
            >
              <div className={`paxi-referral-progress-fill h-full rounded-full ${isConfirmed ? 'bg-success' : 'bg-gradient-to-r from-gold to-amber-300'}`} style={{ width: `${(progress / 2) * 100}%` }} />
            </div>

            {!compact && (
              <ol className="mt-3 grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-2">
                <RequirementStep number={1} label="Daily check-in" completed={checkinDone} />
                <RequirementStep number={2} label="Mining claim" completed={miningDone} />
              </ol>
            )}

            <p className="mt-2 text-[11px] leading-5 text-mist">
              {isConfirmed
                ? 'Complete. Both onboarding actions are server-confirmed, and this invite now counts toward your referral milestones.'
                : bothActionsDone
                  ? 'Both actions are recorded. PAXI is verifying the final referral status before counting it toward milestones.'
                  : 'Your invite is registered. The remaining requirement will be counted as soon as PAXI records it.'}
            </p>
          </article>
        );
      })}
      {visible.length < referrals.length && (
        <p className="text-center text-xs text-mist">Showing {visible.length} of {referrals.length} invited accounts.</p>
      )}
    </div>
  );
}
