-- ============================================================================
-- PAXI - Real Season 0 Economy Numbers
--
-- Replaces every placeholder default from earlier sessions with the real
-- numbers from the design doc. Everything here lands in the same tables
-- the admin panel already edits (vip_tiers, mining_config,
-- lucky_draw_ticket_bundles, marketplace_items, ad_configs) - admin can
-- still change any of these values after this seed runs; this just sets
-- the starting point instead of leaving them empty/placeholder.
--
-- Explicitly NOT covered here (flagged, not faked):
--   - Referral milestones at 50 referrals (VIP 1 trial) and 100 (a
--     cosmetic "title") - both need small features that don't exist yet
--     (a time-limited free VIP grant path, and a title/name-badge
--     cosmetic slot). Milestones 5/10/25 (tickets/key/mystery box) ARE
--     seeded below since those map cleanly onto existing item rewards.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- VIP tiers: real pricing + slot caps
-- ----------------------------------------------------------------------------
alter table public.vip_tiers
  add column if not exists max_slots int; -- null = unlimited

insert into public.vip_tiers (code, name, sort_order, price_usdt, duration_days, mining_multiplier, xp_multiplier, max_slots, is_active)
values
  ('vip1', 'VIP 1', 1, 11, 30, 1.5, 1.2, 2000, true),
  ('vip2', 'VIP 2', 2, 7,  30, 1.3, 1.15, 1500, true),
  ('vip3', 'VIP 3', 3, 4,  30, 1.15, 1.1, 1000, true)
on conflict (code) do update set
  price_usdt = excluded.price_usdt,
  duration_days = excluded.duration_days,
  max_slots = excluded.max_slots,
  is_active = true;

-- Enforce the slot cap: purchase_vip_tier now checks how many users
-- currently hold an active membership on this tier before selling
-- another one. Everything else in the function is unchanged from the
-- booster-effects version.
create or replace function public.purchase_vip_tier(
  p_user_id uuid,
  p_vip_tier_id uuid,
  p_idempotency_key text
)
returns public.vip_memberships
language plpgsql
security definer
set search_path = public
as $$
declare
  v_claim_id uuid;
  v_existing jsonb;
  v_tier public.vip_tiers;
  v_current public.vip_memberships;
  v_membership public.vip_memberships;
  v_starts_from timestamptz;
  v_active_holders int;
begin
  v_claim_id := public.claim_idempotency_key('vip_purchase', p_idempotency_key, p_user_id);
  if v_claim_id is null then
    v_existing := public.get_idempotent_result('vip_purchase', p_idempotency_key);
    if v_existing is null then
      raise exception 'VIP purchase % is already being processed', p_idempotency_key;
    end if;
    select * into v_membership from public.vip_memberships where id = (v_existing ->> 'id')::uuid;
    return v_membership;
  end if;

  select * into v_tier
  from public.vip_tiers
  where id = p_vip_tier_id and is_active = true
  for update;

  if not found then
    raise exception 'VIP tier % not found or inactive.', p_vip_tier_id;
  end if;
  if v_tier.price_usdt is null or v_tier.price_usdt <= 0 then
    raise exception 'VIP tier % does not have a price configured yet.', v_tier.code;
  end if;

  if v_tier.max_slots is not null then
    select count(*) into v_active_holders
    from public.vip_memberships
    where vip_tier_id = p_vip_tier_id
      and is_active = true
      and (expires_at is null or expires_at > now())
      and user_id <> p_user_id; -- a renewal shouldn't count against its own slot

    if v_active_holders >= v_tier.max_slots then
      raise exception '% is full (% / % slots taken). Try again once a slot frees up.',
        v_tier.name, v_active_holders, v_tier.max_slots;
    end if;
  end if;

  perform public.wallet_adjust_balance(
    p_user_id,
    'usdt',
    'debit',
    v_tier.price_usdt,
    'vip_purchase',
    v_claim_id,
    'VIP purchase: ' || v_tier.name,
    p_idempotency_key || ':wallet_debit'
  );

  update public.vip_memberships
  set is_active = false
  where user_id = p_user_id and is_active = true and vip_tier_id <> p_vip_tier_id;

  select * into v_current
  from public.vip_memberships
  where user_id = p_user_id
    and vip_tier_id = p_vip_tier_id
    and is_active = true
    and (expires_at is null or expires_at > now())
  order by started_at desc
  limit 1;

  v_starts_from := greatest(now(), coalesce(v_current.expires_at, now()));

  insert into public.vip_memberships (
    id, user_id, vip_tier_id, started_at, expires_at, is_active,
    payment_reference_type, payment_reference_id
  ) values (
    v_claim_id, p_user_id, p_vip_tier_id, now(),
    case when v_tier.duration_days is null then null
         else v_starts_from + make_interval(days => v_tier.duration_days) end,
    true, 'vip_purchase', v_claim_id
  )
  returning * into v_membership;

  if v_current.id is not null and v_current.id <> v_membership.id then
    update public.vip_memberships set is_active = false where id = v_current.id;
  end if;

  update public.idempotency_keys
  set result = jsonb_build_object('id', v_membership.id)
  where id = v_claim_id;

  return v_membership;
end;
$$;

revoke execute on function public.purchase_vip_tier(uuid, uuid, text) from public;
grant execute on function public.purchase_vip_tier(uuid, uuid, text) to service_role;

-- ----------------------------------------------------------------------------
-- Mining config: free tier + one VIP tier each, sized so a once-a-day
-- claim yields the doc's target PAXI/day (rate is per-hour internally,
-- session length 24h, max 1 session/day - matches "claim once per day").
-- ----------------------------------------------------------------------------
insert into public.mining_config (tier_code, vip_tier_id, base_rate_per_hour, reward_currency, session_duration_minutes, cooldown_minutes, max_daily_sessions, is_active)
select 'free', null, 0.002, 'tokens', 1440, 0, null, true
where not exists (select 1 from public.mining_config where tier_code = 'free');

insert into public.mining_config (tier_code, vip_tier_id, base_rate_per_hour, reward_currency, session_duration_minutes, cooldown_minutes, max_daily_sessions, is_active)
select 'vip1', vt.id, 0.83 / 24, 'tokens', 1440, 0, 1, true
from public.vip_tiers vt where vt.code = 'vip1'
on conflict (tier_code) do update set base_rate_per_hour = excluded.base_rate_per_hour, vip_tier_id = excluded.vip_tier_id;

insert into public.mining_config (tier_code, vip_tier_id, base_rate_per_hour, reward_currency, session_duration_minutes, cooldown_minutes, max_daily_sessions, is_active)
select 'vip2', vt.id, 0.50 / 24, 'tokens', 1440, 0, 1, true
from public.vip_tiers vt where vt.code = 'vip2'
on conflict (tier_code) do update set base_rate_per_hour = excluded.base_rate_per_hour, vip_tier_id = excluded.vip_tier_id;

insert into public.mining_config (tier_code, vip_tier_id, base_rate_per_hour, reward_currency, session_duration_minutes, cooldown_minutes, max_daily_sessions, is_active)
select 'vip3', vt.id, 0.33 / 24, 'tokens', 1440, 0, 1, true
from public.vip_tiers vt where vt.code = 'vip3'
on conflict (tier_code) do update set base_rate_per_hour = excluded.base_rate_per_hour, vip_tier_id = excluded.vip_tier_id;

-- ----------------------------------------------------------------------------
-- Lucky Draw ticket bundles: real bulk pricing
-- ----------------------------------------------------------------------------
delete from public.lucky_draw_ticket_bundles; -- clear any placeholder rows from earlier testing

insert into public.lucky_draw_ticket_bundles (quantity, price_amount, price_currency, is_active, sort_order)
values
  (1,   0.10, 'usdt', true, 1),
  (10,  0.90, 'usdt', true, 2),
  (25,  2.00, 'usdt', true, 3),
  (100, 7.00, 'usdt', true, 4);

-- ----------------------------------------------------------------------------
-- Mystery box pricing (marketplace_items had no listings at all yet)
-- ----------------------------------------------------------------------------
insert into public.marketplace_items (item_id, price_amount, price_currency, is_active)
select i.id, p.price, 'usdt', true
from public.items i
join (values
  ('bronze_mystery_box', 0.5),
  ('silver_mystery_box', 1.0),
  ('gold_mystery_box', 2.5),
  ('diamond_mystery_box', 1.5)
) as p(code, price) on p.code = i.code
on conflict (item_id) do update set price_amount = excluded.price_amount, is_active = true;

-- ----------------------------------------------------------------------------
-- Referral milestones (currency + item rewards only - see header note)
-- ----------------------------------------------------------------------------
insert into public.reward_config (code, label, type, item_id, item_quantity)
select 'referral_milestone_5', '5 Referrals: Spin Tickets', 'item', i.id, 5
from public.items i where i.code = 'spin_ticket_normal'
on conflict (code) do update set item_quantity = excluded.item_quantity;

insert into public.reward_config (code, label, type, item_id, item_quantity)
select 'referral_milestone_10', '10 Referrals: Bronze Key', 'item', i.id, 1
from public.items i where i.code = 'bronze_key'
on conflict (code) do update set item_quantity = excluded.item_quantity;

insert into public.reward_config (code, label, type, item_id, item_quantity)
select 'referral_milestone_25', '25 Referrals: Bronze Mystery Box', 'item', i.id, 1
from public.items i where i.code = 'bronze_mystery_box'
on conflict (code) do update set item_quantity = excluded.item_quantity;

insert into public.referral_milestone_config (milestone_count, reward_config_id, is_active)
select 5, id, true from public.reward_config where code = 'referral_milestone_5'
on conflict (milestone_count) do update set reward_config_id = excluded.reward_config_id;

insert into public.referral_milestone_config (milestone_count, reward_config_id, is_active)
select 10, id, true from public.reward_config where code = 'referral_milestone_10'
on conflict (milestone_count) do update set reward_config_id = excluded.reward_config_id;

insert into public.referral_milestone_config (milestone_count, reward_config_id, is_active)
select 25, id, true from public.reward_config where code = 'referral_milestone_25'
on conflict (milestone_count) do update set reward_config_id = excluded.reward_config_id;

-- ----------------------------------------------------------------------------
-- Ads: real reward rate, currency, and daily cap
-- ----------------------------------------------------------------------------
update public.ad_configs
set reward_amount = 0.003, reward_currency = 'tokens', daily_limit = 30, cooldown_seconds = 15
where ad_type = 'rewarded_video'
  and ad_provider_id = (select id from public.ad_providers where name = 'Monetag');

insert into public.ad_providers (name, is_active)
values ('AdsGram', true)
on conflict (name) do nothing;

insert into public.ad_configs (ad_provider_id, ad_type, reward_amount, reward_currency, daily_limit, cooldown_seconds)
select id, 'rewarded_video', 0.003, 'tokens', 30, 15
from public.ad_providers where name = 'AdsGram'
on conflict (ad_provider_id, ad_type) do update set
  reward_amount = excluded.reward_amount, reward_currency = excluded.reward_currency,
  daily_limit = excluded.daily_limit, cooldown_seconds = excluded.cooldown_seconds;
