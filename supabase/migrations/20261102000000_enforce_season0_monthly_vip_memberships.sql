-- PAXI Season 0: paid VIP tiers are monthly memberships.
-- Corrects only non-paid active annual-style records; referral/promotional
-- trials and paid purchase records are preserved.

begin;

update public.vip_tiers
set duration_days = 30
where code in ('vip1', 'vip2', 'vip3')
  and duration_days is distinct from 30;

update public.vip_memberships as membership
set expires_at = membership.started_at + make_interval(days => 30),
    is_active = case
      when membership.started_at + make_interval(days => 30) <= now() then false
      else membership.is_active
    end
from public.vip_tiers as tier
where membership.vip_tier_id = tier.id
  and membership.is_active = true
  and tier.code in ('vip1', 'vip2', 'vip3')
  and membership.expires_at > membership.started_at + make_interval(days => 31)
  and membership.payment_reference_type is null;

commit;
