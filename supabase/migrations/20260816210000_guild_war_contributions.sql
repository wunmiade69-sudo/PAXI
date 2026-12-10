-- PAXI Guild Wars contribution accrual
-- Additive, idempotent, and tied to the existing wallet ledger.
-- No wallet balances are changed by this migration.

create table public.guild_contribution_events (
  id uuid primary key default gen_random_uuid(),
  guild_war_id uuid not null references public.guild_wars (id) on delete cascade,
  guild_id uuid not null references public.guilds (id) on delete cascade,
  user_id uuid not null references public.users (id) on delete cascade,
  wallet_transaction_id uuid not null references public.wallet_transactions (id) on delete restrict,
  source_type text not null,
  source_reference_id uuid,
  contribution_points bigint not null check (contribution_points > 0),
  created_at timestamptz not null default now(),
  unique (wallet_transaction_id)
);

create index guild_contribution_events_war_idx
  on public.guild_contribution_events (guild_war_id, created_at desc);

create index guild_contribution_events_guild_idx
  on public.guild_contribution_events (guild_id, created_at desc);

alter table public.guild_contribution_events enable row level security;
revoke all on public.guild_contribution_events from anon, authenticated;

create or replace function public.ensure_current_guild_war(p_season_id uuid)
returns public.guild_wars
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := public.current_user_id();
  v_week_start date := date_trunc('week', current_date)::date;
  v_week_end date := v_week_start + 7;
  v_war public.guild_wars;
begin
  if v_user_id is null then
    raise exception 'authentication required';
  end if;

  if not exists (select 1 from public.seasons where id = p_season_id) then
    raise exception 'season not found';
  end if;

  insert into public.guild_wars (
    season_id,
    week_start,
    week_end,
    status,
    prize_pool_tokens
  ) values (
    p_season_id,
    v_week_start,
    v_week_end,
    'active',
    0
  )
  on conflict (season_id, week_start) do update
    set status = case
      when public.guild_wars.status = 'scheduled' then 'active'
      else public.guild_wars.status
    end,
    updated_at = now()
  returning * into v_war;

  if v_war.id is null then
    select * into v_war
    from public.guild_wars
    where season_id = p_season_id and week_start = v_week_start;
  end if;

  return v_war;
end;
$$;

grant execute on function public.ensure_current_guild_war(uuid) to authenticated;

create or replace function public.record_guild_contribution(
  p_user_id uuid,
  p_contribution_points bigint,
  p_wallet_transaction_id uuid,
  p_source_type text,
  p_source_reference_id uuid default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_member public.guild_members;
  v_war public.guild_wars;
  v_event_id uuid;
begin
  if p_contribution_points is null or p_contribution_points <= 0 then
    return;
  end if;

  if p_wallet_transaction_id is null then
    raise exception 'wallet transaction is required';
  end if;

  if exists (
    select 1 from public.guild_contribution_events
    where wallet_transaction_id = p_wallet_transaction_id
  ) then
    return;
  end if;

  select gm.* into v_member
  from public.guild_members gm
  where gm.user_id = p_user_id
  for update;

  if v_member.guild_id is null then
    return;
  end if;

  select w.* into v_war
  from public.guild_wars w
  join public.guilds g on g.season_id = w.season_id
  where g.id = v_member.guild_id
    and w.status = 'active'
    and current_date >= w.week_start
    and current_date < w.week_end
  order by w.week_start desc
  limit 1
  for update;

  if v_war.id is null then
    return;
  end if;

  insert into public.guild_contribution_events (
    guild_war_id,
    guild_id,
    user_id,
    wallet_transaction_id,
    source_type,
    source_reference_id,
    contribution_points
  ) values (
    v_war.id,
    v_member.guild_id,
    p_user_id,
    p_wallet_transaction_id,
    coalesce(nullif(trim(p_source_type), ''), 'wallet_credit'),
    p_source_reference_id,
    p_contribution_points
  )
  on conflict (wallet_transaction_id) do nothing
  returning id into v_event_id;

  if v_event_id is null then
    return;
  end if;

  update public.guild_members
  set contribution_points = contribution_points + p_contribution_points,
      updated_at = now()
  where guild_id = v_member.guild_id and user_id = p_user_id;

  insert into public.guild_war_scores (
    guild_war_id,
    guild_id,
    score_points
  ) values (
    v_war.id,
    v_member.guild_id,
    p_contribution_points
  )
  on conflict (guild_war_id, guild_id) do update
    set score_points = public.guild_war_scores.score_points + excluded.score_points,
        updated_at = now();
end;
$$;

revoke all on function public.record_guild_contribution(uuid, bigint, uuid, text, uuid) from public;
grant execute on function public.record_guild_contribution(uuid, bigint, uuid, text, uuid) to service_role;

create or replace function public.sync_guild_contribution_from_wallet_tx()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_points bigint;
begin
  if new.currency = 'points'::public.currency_type
    and new.direction = 'credit'::public.ledger_direction
    and new.amount > 0
    and new.reference_type in (
      'mining_session',
      'mining_session_booster',
      'checkin',
      'checkin_reward_rate_bonus',
      'ad_reward',
      'task_reward',
      'spin_reward',
      'referral_reward'
    ) then
    v_points := floor(new.amount)::bigint;
    if v_points > 0 then
      perform public.record_guild_contribution(
        new.user_id,
        v_points,
        new.id,
        new.reference_type,
        new.reference_id
      );
    end if;
  end if;
  return new;
end;
$$;

revoke all on function public.sync_guild_contribution_from_wallet_tx() from public;

drop trigger if exists trg_wallet_transactions_guild_contribution on public.wallet_transactions;
create trigger trg_wallet_transactions_guild_contribution
after insert on public.wallet_transactions
for each row execute function public.sync_guild_contribution_from_wallet_tx();

comment on table public.guild_contribution_events is 'Idempotent links from real point wallet credits to the active Guild Wars score.';
comment on function public.ensure_current_guild_war(uuid) is 'Creates or activates the current zero-prize Guild Wars window for an authenticated season user.';
comment on function public.record_guild_contribution(uuid, bigint, uuid, text, uuid) is 'Service-role-only idempotent Guild Wars score accrual primitive.';
