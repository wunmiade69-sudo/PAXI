/**
 * PAXI style reminder: this service is data-only. Referral codes, invite
 * status, qualification counts, and rewards remain server-authoritative.
 * The player can read only their own server-projected referral information.
 */
import { supabase } from '@lib/supabase/supabaseClient';

export interface ReferralEntry {
  id: string;
  userId: string;
  displayName: string;
  joinedAt: string;
  isValidated: boolean;
  qualifyingActivityCount: number;
  dailyCheckinCompleted: boolean;
  miningClaimCompleted: boolean;
  lastActivityAt: string | null;
}

export interface MilestoneProgress {
  milestoneCount: number;
  label: string;
  isReached: boolean;
  isClaimed: boolean;
}

const REFERRAL_REWARD_REFERENCE_TYPES = ['referral_milestone'];

/**
 * Caller-bound server projection. It returns the current user's referral list
 * only, plus the authoritative two-step onboarding status for every invite.
 */
export async function getMyReferrals(): Promise<ReferralEntry[]> {
  const { data, error } = await (supabase as any).rpc('get_my_referral_status_details');
  if (error) throw new Error(error.message);

  return (data ?? []).map((row: any) => ({
    id: row.id,
    userId: row.referee_id,
    displayName:
      typeof row.display_name === 'string' && row.display_name.trim().length > 0
        ? row.display_name.trim()
        : 'Telegram user',
    joinedAt: row.joined_at,
    isValidated: Boolean(row.is_validated),
    qualifyingActivityCount: Math.min(2, Math.max(0, Number(row.qualifying_activity_count) || 0)),
    dailyCheckinCompleted: Boolean(row.daily_checkin_completed) || Boolean(row.is_validated),
    miningClaimCompleted: Boolean(row.mining_claim_completed) || Boolean(row.is_validated),
    lastActivityAt: typeof row.last_activity_at === 'string' ? row.last_activity_at : null,
  }));
}

/** Total Points actually credited through canonical Referral Program v2 claims. */
export async function getMyReferralPointsEarned(): Promise<number> {
  const { data, error } = await supabase
    .from('wallet_transactions')
    .select('amount::text')
    .eq('currency', 'points')
    .eq('direction', 'credit')
    .in('reference_type', REFERRAL_REWARD_REFERENCE_TYPES);

  if (error) throw new Error(error.message);
  return (data ?? []).reduce((sum, row: any) => sum + parseFloat(row.amount), 0);
}

/**
 * Program v2 milestones are read from canonical configuration and claims.
 * A threshold can be reached without being claimed when a currency pool is not
 * yet ready; the UI must never describe that state as a delivered reward.
 */
export async function getMyMilestoneProgress(validatedReferralCount: number): Promise<MilestoneProgress[]> {
  const [{ data: configs, error: configError }, { data: claims, error: claimError }] = await Promise.all([
    supabase
      .from('referral_milestone_config')
      .select('milestone_count, reward_config(label), vip_trial_days')
      .eq('is_active', true)
      .eq('program_key' as any, 'referral_v2')
      .order('milestone_count', { ascending: true }),
    supabase
      .from('referral_milestone_claims')
      .select('milestone_count')
      .eq('program_key' as any, 'referral_v2'),
  ]);

  if (configError) throw new Error(configError.message);
  if (claimError) throw new Error(claimError.message);

  const claimedCounts = new Set((claims ?? []).map((claim: any) => Number(claim.milestone_count)));

  return (configs ?? []).map((row: any) => ({
    milestoneCount: Number(row.milestone_count),
    label: row.reward_config?.label ?? (row.vip_trial_days ? `VIP 1 trial · ${row.vip_trial_days} days` : 'Reward'),
    isReached: validatedReferralCount >= Number(row.milestone_count),
    isClaimed: claimedCounts.has(Number(row.milestone_count)),
  }));
}

/** The signed-in user's server-issued referral code. */
export async function getMyReferralCode(): Promise<string | null> {
  const { data, error } = await supabase
    .from('referral_codes')
    .select('code')
    .limit(1)
    .maybeSingle();

  if (error) throw new Error(error.message);
  return typeof data?.code === 'string' && data.code.length > 0 ? data.code : null;
}
