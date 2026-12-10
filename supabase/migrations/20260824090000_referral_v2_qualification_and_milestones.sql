-- PAXI Referral Program v2
--
-- This migration intentionally changes only future referral-program behavior.
-- Existing relationships, balances, inventory, memberships, reward claims, and
-- pool balances are not backfilled or credited here. A referral remains pending
-- until the referred account completes BOTH canonical, server-recorded events:
-- a daily check-in and a completed mining claim.

-- Associate currency milestones with a specific canonical reward pool instead
-- of relying on a category lookup. Program identity makes v2 claims distinct
-- from legacy claims, while each milestone's effective time excludes historical
-- validated relationships from the v2 count.
alter table public.referral_milestone_config
  add column if not exists reward_pool_id uuid references public.reward_pools (id),
  add column if not exists program_key text not null default 'legacy',
  add column if not exists effective_from timestamptz not null default now();

alter table public.referral_milestone_claims
  add column if not exists program_key text not null default 'legacy';

alter table public.referral_milestone_claims
  drop constraint if exists referral_milestone_claims_referrer_id_milestone_count_key;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'referral_milestone_claims_referrer_program_milestone_key'
      and conrelid = 'public.referral_milestone_claims'::regclass
  ) then
    alter table public.referral_milestone_claims
      add constraint referral_milestone_claims_referrer_program_milestone_key
      unique (referrer_id, program_key, milestone_count);
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conname = 'referral_milestone_config_v2_allowed_counts_check'
      and conrelid = 'public.referral_milestone_config'::regclass
  ) then
    alter table public.referral_milestone_config
      add constraint referral_milestone_config_v2_allowed_counts_check
      check (
        program_key <> 'referral_v2'
        or milestone_count in (10, 20, 50, 100, 200, 300)
      );
  end if;
end;
$$;

create index if not exists idx_referral_milestone_claims_program_referrer
  on public.referral_milestone_claims (program_key, referrer_id, milestone_count);

create index if not exists idx_referral_relationships_referrer_v2_validated
  on public.referral_relationships (referrer_id, validated_at)
  where is_validated = true;

-- Retire the previous referral incentive rows. They remain historically
-- auditable but cannot be selected by the v2 validation procedure.
update public.referral_milestone_config
set is_active = false,
    program_key = 'legacy',
    updated_at = now();

update public.reward_config
set is_active = false
where code in (
  'referral_per_referral_points',
  'referral_per_referral_ticket',
  'referral_milestone_5',
  'referral_milestone_10',
  'referral_milestone_25',
  'referral_milestone_100'
);

-- Only these two canonical events are qualification events. Legacy browser
-- reportable task rows are retained for audit history but made inactive.
insert into public.referral_onboarding_tasks_config (task_code, description, is_active)
values
  ('daily_checkin', 'Complete one server-recorded daily check-in.', true),
  ('mining_claim', 'Complete one server-recorded mining claim.', true)
on conflict (task_code) do update
set description = excluded.description,
    is_active = true,
    updated_at = now();

update public.referral_onboarding_tasks_config
set is_active = false,
    updated_at = now()
where task_code not in ('daily_checkin', 'mining_claim')
  and is_active = true;

-- The OG Badge already exists as a canonical achievement cosmetic in supported
-- deployments. The upsert preserves that identity while making the v2 catalog
-- self-contained for new deployments.
insert into public.items (
  category, code, name, description, rarity, is_tradeable, is_active, metadata
)
values (
  'cosmetic',
  'og_badge',
  'OG Badge',
  'Achievement badge for original PAXI supporters and approved referral milestones.',
  'epic',
  false,
  true,
  jsonb_build_object('cosmetic_slot', 'badge_slot')
)
on conflict (code) do update
set category = excluded.category,
    name = excluded.name,
    description = excluded.description,
    rarity = excluded.rarity,
    is_tradeable = false,
    is_active = true,
    metadata = excluded.metadata;

-- This is an inventory-ledger collectible, not an on-chain mint. It is
-- non-tradeable and has no ownership record until a future qualifying user
-- reaches the 300-referral milestone through the canonical grant path.
insert into public.items (
  category, code, name, description, rarity, is_tradeable, is_active, metadata
)
values (
  'cosmetic',
  'paxi_referral_nft',
  'Exclusive PAXI NFT',
  'A non-tradeable PAXI referral collectible recorded through the canonical inventory ledger.',
  'mythic',
  false,
  true,
  jsonb_build_object(
    'cosmetic_slot', 'badge_slot',
    'asset_kind', 'nft_collectible',
    'program', 'referral_v2',
    'milestone', 300
  )
)
on conflict (code) do update
set category = excluded.category,
    name = excluded.name,
    description = excluded.description,
    rarity = excluded.rarity,
    is_tradeable = false,
    is_active = true,
    metadata = excluded.metadata;

insert into public.reward_config (
  code, label, type, currency_type, amount, item_id, item_quantity, description, is_active
)
values
  (
    'referral_v2_milestone_10_points',
    '10 Valid Referrals: 20,000 Points',
    'currency', 'points', 20000, null, null,
    'Referral Program v2 milestone reward.', true
  ),
  (
    'referral_v2_milestone_20_points',
    '20 Valid Referrals: 50,000 Points',
    'currency', 'points', 50000, null, null,
    'Referral Program v2 milestone reward.', true
  ),
  (
    'referral_v2_milestone_50_usdt',
    '50 Valid Referrals: 3 USDT',
    'currency', 'usdt', 3, null, null,
    'Referral Program v2 milestone reward. Requires an active, matching USDT referral pool.', true
  )
on conflict (code) do update
set label = excluded.label,
    type = excluded.type,
    currency_type = excluded.currency_type,
    amount = excluded.amount,
    item_id = null,
    item_quantity = null,
    description = excluded.description,
    is_active = true;

insert into public.reward_config (
  code, label, type, item_id, item_quantity, description, is_active
)
select
  'referral_v2_milestone_100_og_badge',
  '100 Valid Referrals: OG Badge',
  'item',
  i.id,
  1,
  'Referral Program v2 OG Badge achievement reward.',
  true
from public.items i
where i.code = 'og_badge'
on conflict (code) do update
set label = excluded.label,
    type = excluded.type,
    item_id = excluded.item_id,
    item_quantity = excluded.item_quantity,
    description = excluded.description,
    is_active = true;

insert into public.reward_config (
  code, label, type, item_id, item_quantity, description, is_active
)
select
  'referral_v2_milestone_300_nft',
  '300 Valid Referrals: Exclusive PAXI NFT',
  'item',
  i.id,
  1,
  'Referral Program v2 collectible achievement reward.',
  true
from public.items i
where i.code = 'paxi_referral_nft'
on conflict (code) do update
set label = excluded.label,
    type = excluded.type,
    item_id = excluded.item_id,
    item_quantity = excluded.item_quantity,
    description = excluded.description,
    is_active = true;

-- Program v2 uses the pre-existing, active points referral pool when it is
-- available. This statement does not fund, allocate, debit, or credit a pool.
-- No USDT pool is created here: the 50-referral award remains safely pending
-- until an administrator maps a real active USDT referral pool.
insert into public.referral_milestone_config (
  milestone_count,
  reward_config_id,
  bonus_reward_config_id,
  reward_pool_id,
  vip_trial_tier_id,
  vip_trial_days,
  is_active,
  program_key,
  effective_from
)
values
  (
    10,
    (select id from public.reward_config where code = 'referral_v2_milestone_10_points'),
    null,
    (select id from public.reward_pools where name = 'Referral Rewards Pool' and category = 'referral' and currency = 'points' and is_active = true limit 1),
    null, null, true, 'referral_v2', now()
  ),
  (
    20,
    (select id from public.reward_config where code = 'referral_v2_milestone_20_points'),
    null,
    (select id from public.reward_pools where name = 'Referral Rewards Pool' and category = 'referral' and currency = 'points' and is_active = true limit 1),
    null, null, true, 'referral_v2', now()
  ),
  (
    50,
    (select id from public.reward_config where code = 'referral_v2_milestone_50_usdt'),
    null,
    null,
    null, null, true, 'referral_v2', now()
  ),
  (
    100,
    (select id from public.reward_config where code = 'referral_v2_milestone_100_og_badge'),
    null,
    null,
    null, null, true, 'referral_v2', now()
  ),
  (
    200,
    null,
    null,
    null,
    (select id from public.vip_tiers where code = 'vip1' and is_active = true limit 1),
    60, true, 'referral_v2', now()
  ),
  (
    300,
    (select id from public.reward_config where code = 'referral_v2_milestone_300_nft'),
    null,
    null,
    null, null, true, 'referral_v2', now()
  )
on conflict (milestone_count) do update
set reward_config_id = excluded.reward_config_id,
    bonus_reward_config_id = null,
    reward_pool_id = excluded.reward_pool_id,
    vip_trial_tier_id = excluded.vip_trial_tier_id,
    vip_trial_days = excluded.vip_trial_days,
    is_active = excluded.is_active,
    program_key = excluded.program_key,
    effective_from = excluded.effective_from,
    updated_at = now();

-- Inserts qualifying progress only when a canonical server event succeeds.
-- This remains service-role-only; it intentionally cannot be used by a browser
-- to claim an arbitrary onboarding task.
create or replace function public.record_referral_qualifying_activity(
  p_referee_id uuid,
  p_task_code text
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_task_id uuid;
begin
  if p_task_code not in ('daily_checkin', 'mining_claim') then
    raise exception 'Unsupported referral qualification activity.';
  end if;

  if not exists (
    select 1
    from public.referral_relationships
    where referee_id = p_referee_id
      and is_validated = false
  ) then
    return;
  end if;

  select id into v_task_id
  from public.referral_onboarding_tasks_config
  where task_code = p_task_code
    and is_active = true;

  if v_task_id is null then
    return;
  end if;

  insert into public.referee_onboarding_progress (referee_id, task_id)
  values (p_referee_id, v_task_id)
  on conflict (referee_id, task_id) do nothing;

  perform public.validate_referral_and_grant_reward(p_referee_id);
end;
$$;

revoke execute on function public.record_referral_qualifying_activity(uuid, text) from public;
grant execute on function public.record_referral_qualifying_activity(uuid, text) to service_role;

-- Keep the historical procedure for service-role integrations, but route it
-- through the restricted canonical-event gate.
create or replace function public.report_referee_onboarding_task_completion(
  p_referee_id uuid,
  p_task_code text
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  perform public.record_referral_qualifying_activity(p_referee_id, p_task_code);
end;
$$;

revoke execute on function public.report_referee_onboarding_task_completion(uuid, text) from public;
grant execute on function public.report_referee_onboarding_task_completion(uuid, text) to service_role;

-- Referrals can only advance when their distinct canonical activities total
-- exactly two. Milestones are evaluated once per referrer/program/threshold,
-- use an advisory lock to serialize concurrent referrals, and pass the
-- explicit matching pool to the canonical immutable reward engine.
create or replace function public.validate_referral_and_grant_reward(
  p_referee_id uuid
)
returns public.referral_relationships
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_referral public.referral_relationships;
  v_completed_tasks_count int;
  v_total_referrals int;
  v_milestone record;
  v_pool public.reward_pools;
begin
  select * into v_referral
  from public.referral_relationships
  where referee_id = p_referee_id
    and is_validated = false
  for update;

  if not found then
    return null;
  end if;

  select count(distinct progress.task_id)
    into v_completed_tasks_count
  from public.referee_onboarding_progress progress
  join public.referral_onboarding_tasks_config task
    on task.id = progress.task_id
  where progress.referee_id = p_referee_id
    and task.is_active = true
    and task.task_code in ('daily_checkin', 'mining_claim');

  if v_completed_tasks_count <> 2 then
    return null;
  end if;

  update public.referral_relationships
  set is_validated = true,
      validated_at = now()
  where id = v_referral.id
  returning * into v_referral;

  -- Different referees can qualify at the same time. Serialize each
  -- referrer's milestone evaluation before inspecting claims or pools.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('referral_milestone:referral_v2:' || v_referral.referrer_id::text, 0)
  );

  perform public.report_achievement_event(
    v_referral.referrer_id,
    'referral_milestone_count',
    1,
    'increment'
  );

  for v_milestone in
    select
      milestone.*,
      reward.type as reward_type,
      reward.currency_type as reward_currency,
      reward.amount as reward_amount
    from public.referral_milestone_config milestone
    left join public.reward_config reward on reward.id = milestone.reward_config_id
    where milestone.is_active = true
      and milestone.program_key = 'referral_v2'
      and not exists (
        select 1
        from public.referral_milestone_claims claim
        where claim.referrer_id = v_referral.referrer_id
          and claim.program_key = milestone.program_key
          and claim.milestone_count = milestone.milestone_count
      )
    order by milestone.milestone_count asc
  loop
    select count(*) into v_total_referrals
    from public.referral_relationships relationship
    where relationship.referrer_id = v_referral.referrer_id
      and relationship.is_validated = true
      and relationship.validated_at >= v_milestone.effective_from;

    if v_total_referrals < v_milestone.milestone_count then
      continue;
    end if;

    if v_milestone.reward_config_id is not null then
      if v_milestone.reward_type = 'currency' then
        select * into v_pool
        from public.reward_pools
        where id = v_milestone.reward_pool_id
          and is_active = true
          and currency = v_milestone.reward_currency
        for update;

        -- A missing, mismatched, inactive, or underfunded pool never grants a
        -- partial reward and never marks the milestone claimed. A later future
        -- qualifying referral can safely retry after an administrator configures
        -- an appropriate pool.
        if not found
          or v_milestone.reward_amount is null
          or v_pool.total_allocated - v_pool.total_distributed < v_milestone.reward_amount then
          continue;
        end if;

        perform public.grant_reward(
          v_referral.referrer_id,
          v_milestone.reward_config_id,
          v_milestone.reward_pool_id,
          'referral_milestone',
          v_referral.id,
          'referral_milestone:' || v_milestone.program_key || ':' || v_referral.referrer_id || ':' || v_milestone.milestone_count
        );
      elsif v_milestone.reward_type = 'item' then
        perform public.grant_reward(
          v_referral.referrer_id,
          v_milestone.reward_config_id,
          null,
          'referral_milestone',
          v_referral.id,
          'referral_milestone:' || v_milestone.program_key || ':' || v_referral.referrer_id || ':' || v_milestone.milestone_count
        );
      else
        raise exception 'Referral milestone % has an unsupported reward configuration.', v_milestone.milestone_count;
      end if;
    end if;

    if v_milestone.vip_trial_tier_id is not null then
      if not exists (
        select 1
        from public.vip_tiers
        where id = v_milestone.vip_trial_tier_id
          and is_active = true
      ) then
        continue;
      end if;

      perform public.grant_vip_trial(
        v_referral.referrer_id,
        v_milestone.vip_trial_tier_id,
        coalesce(v_milestone.vip_trial_days, 60),
        'referral_milestone',
        v_referral.id
      );
    end if;

    insert into public.referral_milestone_claims (
      referrer_id,
      program_key,
      milestone_count
    ) values (
      v_referral.referrer_id,
      v_milestone.program_key,
      v_milestone.milestone_count
    );
  end loop;

  perform public.log_analytics_event(
    'referral_validated',
    p_referee_id,
    jsonb_build_object(
      'referrer_id', v_referral.referrer_id,
      'referral_id', v_referral.id,
      'program_key', 'referral_v2'
    )
  );

  return v_referral;
end;
$$;

revoke execute on function public.validate_referral_and_grant_reward(uuid) from public;
grant execute on function public.validate_referral_and_grant_reward(uuid) to service_role;

-- Event triggers are transactionally coupled to canonical claim success. If a
-- check-in or mining claim later rolls back, its qualification progress and any
-- attempted milestone work roll back with it too.
create or replace function public.track_referral_qualification_from_checkin()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  perform public.record_referral_qualifying_activity(new.user_id, 'daily_checkin');
  return new;
end;
$$;

create or replace function public.track_referral_qualification_from_mining_claim()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  perform public.record_referral_qualifying_activity(new.user_id, 'mining_claim');
  return new;
end;
$$;

drop trigger if exists trg_referral_qualification_from_checkin on public.user_checkins;
create trigger trg_referral_qualification_from_checkin
  after insert on public.user_checkins
  for each row
  execute function public.track_referral_qualification_from_checkin();

drop trigger if exists trg_referral_qualification_from_mining_claim on public.mining_sessions;
create trigger trg_referral_qualification_from_mining_claim
  after update of status on public.mining_sessions
  for each row
  when (old.status is distinct from new.status and new.status = 'claimed')
  execute function public.track_referral_qualification_from_mining_claim();

revoke execute on function public.track_referral_qualification_from_checkin() from public;
revoke execute on function public.track_referral_qualification_from_mining_claim() from public;

-- Caller-bound projection for a referrer. It exposes only the minimum display
-- fields for their own invite list and a canonical 0/2 qualification count.
create or replace function public.get_my_referral_status()
returns table (
  id uuid,
  referee_id uuid,
  display_name text,
  joined_at timestamptz,
  is_validated boolean,
  qualifying_activity_count int
)
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select
    relationship.id,
    relationship.referee_id,
    coalesce(referee.telegram_username, referee.first_name, 'A new user') as display_name,
    relationship.created_at as joined_at,
    relationship.is_validated,
    least(
      2,
      count(distinct progress.task_id) filter (
        where task.is_active = true
          and task.task_code in ('daily_checkin', 'mining_claim')
      )
    )::int as qualifying_activity_count
  from public.referral_relationships relationship
  join public.users referee on referee.id = relationship.referee_id
  left join public.referee_onboarding_progress progress
    on progress.referee_id = relationship.referee_id
  left join public.referral_onboarding_tasks_config task
    on task.id = progress.task_id
  where relationship.referrer_id = public.current_user_id()
  group by
    relationship.id,
    relationship.referee_id,
    referee.telegram_username,
    referee.first_name,
    relationship.created_at,
    relationship.is_validated
  order by relationship.created_at desc;
$$;

revoke execute on function public.get_my_referral_status() from public;
grant execute on function public.get_my_referral_status() to authenticated;
