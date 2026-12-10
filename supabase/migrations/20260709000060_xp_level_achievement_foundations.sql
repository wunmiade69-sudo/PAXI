-- ============================================================================
-- PAXI Sprint 6 - XP, Levels & Achievement Engine
-- Part A: Schema additions + Achievement event/claim functions
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Engine linkage columns (same pattern as mining_config/checkin_config/
-- tasks in Sprints 4-5: these tables were created before the reward
-- engine existed).
-- ----------------------------------------------------------------------------
alter table public.levels_config
  add column reward_pool_id uuid references public.reward_pools (id);

alter table public.achievements
  add column reward_pool_id uuid references public.reward_pools (id);

-- XP is awarded ALONGSIDE a config's main reward_config reward, not
-- instead of it - e.g. a check-in day can grant both points AND XP.
-- Nullable: most rows won't grant bonus XP unless the Architect sets one.
alter table public.checkin_config
  add column xp_amount numeric(20, 4) check (xp_amount is null or xp_amount > 0);

alter table public.tasks
  add column xp_amount numeric(20, 4) check (xp_amount is null or xp_amount > 0);

alter table public.mining_config
  add column xp_amount numeric(20, 4) check (xp_amount is null or xp_amount > 0);

-- ----------------------------------------------------------------------------
-- max_supply: generic scarcity cap, reused for BOTH "Genesis: first 200
-- users" and "purchased cosmetics: 3,000 owners" - no cosmetic-specific
-- code exists anywhere; both are just items with a cap. Enforced in
-- inventory_adjust_quantity() (Part B).
-- ----------------------------------------------------------------------------
alter table public.items
  add column max_supply int check (max_supply is null or max_supply > 0);

-- Safe, public aggregate for scarcity UI ("187 / 200 claimed") - never
-- exposes WHO owns an item, only counts. Uses the view owner's
-- privileges (not security_invoker) deliberately, so the count reflects
-- ALL owners, not just rows RLS would let the caller see individually.
create view public.item_supply_status as
select
  i.id as item_id,
  i.code,
  i.max_supply,
  count(ui.user_id) filter (where ui.quantity > 0) as current_owner_count,
  case when i.max_supply is not null
    then greatest(0, i.max_supply - count(ui.user_id) filter (where ui.quantity > 0))
    else null
  end as remaining
from public.items i
left join public.user_inventory ui on ui.item_id = i.id
where i.is_active = true
group by i.id, i.code, i.max_supply;

grant select on public.item_supply_status to authenticated;

-- ----------------------------------------------------------------------------
-- user_level_ups
-- Append-only log of every level transition, separate from
-- user_xp_transactions (which logs XP deltas, not level crossings).
-- Supports a future "recently leveled up" feed/notification without
-- re-deriving it from XP history.
-- ----------------------------------------------------------------------------
create table public.user_level_ups (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  previous_level int not null,
  new_level int not null,
  xp_at_levelup numeric(20, 4) not null,
  created_at timestamptz not null default now()
);

create index idx_user_level_ups_user_id on public.user_level_ups (user_id, created_at desc);

alter table public.user_level_ups enable row level security;

create policy "users can view their own level ups"
  on public.user_level_ups for select
  to authenticated
  using (user_id = public.current_user_id());

create trigger trg_user_level_ups_immutable_update
  before update on public.user_level_ups
  for each row execute function public.prevent_mutation();
create trigger trg_user_level_ups_immutable_delete
  before delete on public.user_level_ups
  for each row execute function public.prevent_mutation();

-- ----------------------------------------------------------------------------
-- Extend the Sprint 3 guard on user_xp to also cover current_level -
-- deferred at the time (no controlled function existed yet for it);
-- credit_xp() (Part B) is now that function.
-- ----------------------------------------------------------------------------
create or replace function public.guard_user_xp_update()
returns trigger
language plpgsql
as $$
begin
  if current_setting('paxi.allow_xp_update', true) is distinct from 'on' then
    if new.current_xp is distinct from old.current_xp
      or new.current_level is distinct from old.current_level then
      raise exception 'Direct XP/level updates are not allowed - use public.credit_xp()';
    end if;
  end if;
  return new;
end;
$$;

-- ----------------------------------------------------------------------------
-- Guard trigger: user_achievements can only change through
-- report_achievement_event()/claim_achievement_reward(). Same
-- defense-in-depth pattern as user_task_progress in Sprint 5 - there is
-- no INSERT/UPDATE policy for `authenticated` on this table either, so
-- this is a second, independent line of defense.
-- ----------------------------------------------------------------------------
create or replace function public.guard_user_achievements_update()
returns trigger
language plpgsql
as $$
begin
  if current_setting('paxi.allow_achievement_progress_update', true) is distinct from 'on' then
    raise exception
      'Direct achievement progress changes are not allowed - use public.report_achievement_event() or public.claim_achievement_reward()';
  end if;
  return new;
end;
$$;

create trigger trg_user_achievements_guard_update
  before update on public.user_achievements
  for each row execute function public.guard_user_achievements_update();

-- ----------------------------------------------------------------------------
-- report_achievement_event
-- Parallel to Sprint 5's report_task_event, but for permanent
-- milestones (no period concept) and with two modes:
--   'increment' - adds p_value to current progress (e.g. "complete 50
--                 mining sessions": call with value=1 each claim)
--   'set_max'   - progress becomes greatest(current, p_value) (e.g.
--                 "reach a 7-day streak": call with value=streak_count;
--                 a later streak reset to 1 must NOT undo an already-
--                 earned milestone. Also used for "reach level 100".)
-- service_role only - never callable by a client directly, same as
-- report_task_event.
-- ----------------------------------------------------------------------------
create or replace function public.report_achievement_event(
  p_user_id uuid,
  p_requirement_type text,
  p_value numeric default 1,
  p_mode text default 'increment'
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_achievement public.achievements;
  v_progress public.user_achievements;
  v_new_progress numeric;
  v_newly_unlocked boolean;
begin
  if p_mode not in ('increment', 'set_max') then
    raise exception 'p_mode must be ''increment'' or ''set_max''';
  end if;
  if p_value is null or p_value < 0 then
    raise exception 'p_value must be a non-negative number';
  end if;

  for v_achievement in
    select * from public.achievements
    where requirement_type = p_requirement_type
      and is_active = true
  loop
    select * into v_progress from public.user_achievements
    where user_id = p_user_id and achievement_id = v_achievement.id
    for update;

    if not found then
      insert into public.user_achievements (user_id, achievement_id, progress)
      values (p_user_id, v_achievement.id, 0)
      returning * into v_progress;
    end if;

    if v_progress.unlocked_at is not null then
      continue; -- already unlocked - nothing more to track
    end if;

    if p_mode = 'increment' then
      v_new_progress := least(v_achievement.requirement_value, v_progress.progress + p_value);
    else
      v_new_progress := greatest(v_progress.progress, least(v_achievement.requirement_value, p_value));
    end if;

    v_newly_unlocked := v_new_progress >= v_achievement.requirement_value;

    perform set_config('paxi.allow_achievement_progress_update', 'on', true);
    update public.user_achievements
    set progress = v_new_progress,
        unlocked_at = case when v_newly_unlocked then now() else unlocked_at end
    where id = v_progress.id;
    perform set_config('paxi.allow_achievement_progress_update', 'off', true);
  end loop;
end;
$$;

revoke execute on function public.report_achievement_event(uuid, text, numeric, text) from public;
grant execute on function public.report_achievement_event(uuid, text, numeric, text) to service_role;

-- ----------------------------------------------------------------------------
-- claim_achievement_reward
-- Mirrors claim_task_reward's shape: unlocked_at (automatic) vs
-- claimed_at (explicit) stay separate, so the UI always has a distinct
-- "done" vs "claimed" state.
-- ----------------------------------------------------------------------------
create or replace function public.claim_achievement_reward(
  p_user_id uuid,
  p_achievement_id uuid,
  p_idempotency_key text
)
returns public.user_achievements
language plpgsql
security definer
set search_path = public
as $$
declare
  v_claim_id uuid;
  v_existing jsonb;
  v_achievement public.achievements;
  v_progress public.user_achievements;
begin
  v_claim_id := public.claim_idempotency_key('achievement_claim', p_idempotency_key, p_user_id);
  if v_claim_id is null then
    v_existing := public.get_idempotent_result('achievement_claim', p_idempotency_key);
    if v_existing is null then
      raise exception 'Achievement claim % is already being processed', p_idempotency_key;
    end if;
    select * into v_progress from public.user_achievements where id = (v_existing ->> 'id')::uuid;
    return v_progress;
  end if;

  select * into v_achievement from public.achievements
  where id = p_achievement_id and is_active = true;
  if not found then
    raise exception 'achievement % not found or inactive', p_achievement_id;
  end if;

  select * into v_progress from public.user_achievements
  where user_id = p_user_id and achievement_id = p_achievement_id
  for update;

  if not found then
    raise exception 'no progress recorded for achievement %', p_achievement_id;
  end if;

  if v_progress.unlocked_at is null then
    raise exception 'achievement % is not yet unlocked for user %', p_achievement_id, p_user_id;
  end if;

  if v_progress.claimed_at is not null then
    raise exception 'achievement % reward already claimed', p_achievement_id;
  end if;

  if v_achievement.reward_config_id is not null then
    perform public.grant_reward(
      p_user_id,
      v_achievement.reward_config_id,
      v_achievement.reward_pool_id,
      'achievement',
      v_progress.id,
      p_idempotency_key || ':reward'
    );
  end if;

  perform set_config('paxi.allow_achievement_progress_update', 'on', true);
  update public.user_achievements
  set claimed_at = now()
  where id = v_progress.id
  returning * into v_progress;
  perform set_config('paxi.allow_achievement_progress_update', 'off', true);

  update public.idempotency_keys
  set result = jsonb_build_object('id', v_progress.id)
  where id = v_claim_id;

  return v_progress;
end;
$$;

revoke execute on function public.claim_achievement_reward(uuid, uuid, text) from public;
grant execute on function public.claim_achievement_reward(uuid, uuid, text) to service_role;

-- ----------------------------------------------------------------------------
-- Reference: achievement requirement_type conventions.
--   mining_claims_count   - incremented 1 per mining claim (Part C)
--   checkin_streak        - set_max'd to the current streak (Part C)
--   tasks_completed_count - incremented 1 per task/challenge completion (Part C)
--   reach_level           - set_max'd to the user's new level (Part B)
--   referral_milestone_*  - reserved for the future Referrals sprint
--   marketplace_milestone_* - reserved for the future Marketplace sprint
--   spin_milestone_*      - reserved for the future Spin Wheel sprint
-- ----------------------------------------------------------------------------
