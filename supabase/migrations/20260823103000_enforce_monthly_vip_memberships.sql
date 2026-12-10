-- Approved VIP policy: each paid PAXI VIP tier is a 30-day membership.
-- This migration corrects only active memberships that were previously issued
-- for longer than 31 days. Shorter promotional/referral trials are untouched.

begin;

update public.vip_tiers
set duration_days = 30
where code in ('bronze', 'silver', 'gold', 'platinum', 'diamond')
  and duration_days is distinct from 30;

update public.vip_memberships as membership
set expires_at = membership.started_at + make_interval(days => 30)
from public.vip_tiers as tier
where membership.vip_tier_id = tier.id
  and membership.is_active = true
  and tier.code in ('bronze', 'silver', 'gold', 'platinum', 'diamond')
  and membership.expires_at > membership.started_at + make_interval(days => 31);

commit;
