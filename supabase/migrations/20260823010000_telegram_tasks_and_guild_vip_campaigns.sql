-- Server-authoritative Telegram task verification and Guild/VIP contributor campaigns.
-- Player clients never write task progress, campaign allocations, pool deductions, or wallet credits.

create table if not exists public.telegram_task_targets (
  task_id uuid primary key references public.tasks(id) on delete cascade,
  chat_id bigint not null,
  chat_label text not null check (char_length(trim(chat_label)) between 1 and 80),
  join_url text not null check (join_url ~ '^https://t\.me/'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists telegram_task_targets_chat_task_idx
  on public.telegram_task_targets (chat_id, task_id);

create trigger trg_telegram_task_targets_updated_at
  before update on public.telegram_task_targets
  for each row execute function public.set_updated_at();

alter table public.telegram_task_targets enable row level security;

create policy telegram_task_targets_authenticated_read
  on public.telegram_task_targets for select to authenticated
  using (exists (
    select 1 from public.tasks t
    where t.id = telegram_task_targets.task_id and t.is_active = true
  ));

-- Telegram membership is target-specific: do not use the generic
-- report_task_event() fan-out or a confirmation for one chat could complete
-- every active Telegram task. This procedure creates or completes exactly one
-- configured one-time membership task after its Edge Function has verified
-- membership with the Bot API.
create or replace function public.complete_telegram_membership_task(
  p_user_id uuid,
  p_task_id uuid
)
returns public.user_task_progress
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_task public.tasks;
  v_period_start date;
  v_period_end date;
  v_progress public.user_task_progress;
  v_newly_completed boolean := false;
begin
  select t.* into v_task
  from public.tasks t
  join public.telegram_task_targets target on target.task_id = t.id
  where t.id = p_task_id
    and t.is_active = true
    and t.frequency = 'one_time'
    and t.requirement_type = 'telegram_membership'
  for update of t;
  if not found then
    raise exception 'Telegram membership task is unavailable';
  end if;

  select r.period_start, r.period_end into v_period_start, v_period_end
  from public.resolve_task_period(v_task.frequency, v_task.created_at) r;

  select * into v_progress
  from public.user_task_progress
  where user_id = p_user_id and task_id = v_task.id and period_start = v_period_start
  for update;

  if not found then
    insert into public.user_task_progress (user_id, task_id, period_start, period_end, progress)
    values (p_user_id, v_task.id, v_period_start, v_period_end, 0)
    returning * into v_progress;
  end if;

  if v_progress.completed_at is null then
    v_newly_completed := v_progress.progress < v_task.requirement_value;
    perform set_config('paxi.allow_task_progress_update', 'on', true);
    update public.user_task_progress
    set progress = v_task.requirement_value,
        completed_at = now()
    where id = v_progress.id
    returning * into v_progress;
    perform set_config('paxi.allow_task_progress_update', 'off', true);
  end if;

  if v_newly_completed then
    perform public.report_task_event(p_user_id, 'tasks_completed', 1);
  end if;

  return v_progress;
end;
$$;

revoke execute on function public.complete_telegram_membership_task(uuid, uuid) from public;
grant execute on function public.complete_telegram_membership_task(uuid, uuid) to service_role;

create table if not exists public.guild_vip_campaigns (
  id uuid primary key default gen_random_uuid(),
  guild_war_id uuid not null references public.guild_wars(id) on delete restrict,
  reward_pool_id uuid not null references public.reward_pools(id) on delete restrict,
  name text not null check (char_length(trim(name)) between 1 and 96),
  description text null check (description is null or char_length(description) <= 500),
  status text not null default 'draft' check (status in ('draft', 'active', 'settled', 'cancelled')),
  created_by uuid null references public.admin_users(id) on delete set null,
  settled_at timestamptz null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (guild_war_id)
);

create index if not exists guild_vip_campaigns_status_idx
  on public.guild_vip_campaigns (status, guild_war_id);

create trigger trg_guild_vip_campaigns_updated_at
  before update on public.guild_vip_campaigns
  for each row execute function public.set_updated_at();

create table if not exists public.guild_vip_campaign_payouts (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.guild_vip_campaigns(id) on delete restrict,
  user_id uuid not null references public.users(id) on delete restrict,
  contribution_points numeric(30, 8) not null check (contribution_points > 0),
  amount numeric(30, 8) not null check (amount > 0),
  currency public.currency_type not null,
  created_at timestamptz not null default now(),
  unique (campaign_id, user_id)
);

alter table public.guild_vip_campaigns enable row level security;
alter table public.guild_vip_campaign_payouts enable row level security;

create policy guild_vip_campaigns_authenticated_read
  on public.guild_vip_campaigns for select to authenticated
  using (true);

create policy guild_vip_campaign_payouts_owner_read
  on public.guild_vip_campaign_payouts for select to authenticated
  using (user_id = auth.uid());

-- Settlement is intentionally called only by the existing service-role alert worker.
-- It selects immutable contribution evidence for the target war and intersects it with
-- an unexpired active VIP membership. The campaign pool is locked and debited before
-- every wallet credit, and per-user payouts form an independent replay backstop.
create or replace function public.settle_due_guild_vip_campaigns()
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_campaign public.guild_vip_campaigns;
  v_war public.guild_wars;
  v_pool public.reward_pools;
  v_remaining numeric(30, 8);
  v_total_contribution numeric(30, 8);
  v_eligible_count integer;
  v_index integer;
  v_distributed numeric(30, 8);
  v_amount numeric(30, 8);
  v_row record;
  v_settled integer := 0;
  v_paid integer := 0;
begin
  for v_campaign in
    select c.*
    from public.guild_vip_campaigns c
    join public.guild_wars w on w.id = c.guild_war_id
    where c.status = 'active'
      and w.status = 'settled'
      and w.settled_at is not null
    order by w.settled_at, c.created_at
    for update of c skip locked
  loop
    select * into v_war from public.guild_wars where id = v_campaign.guild_war_id;
    select * into v_pool from public.reward_pools where id = v_campaign.reward_pool_id and is_active = true for update;
    if not found then
      raise exception 'Campaign % reward pool is missing or inactive', v_campaign.id;
    end if;

    v_remaining := v_pool.total_allocated - v_pool.total_distributed;
    if v_remaining <= 0 then
      raise exception 'Campaign % reward pool has no remaining allocation', v_campaign.id;
    end if;

    select count(*), coalesce(sum(eligible.contribution_points), 0)
      into v_eligible_count, v_total_contribution
    from (
      select gce.user_id, sum(gce.points) as contribution_points
      from public.guild_contribution_events gce
      where gce.guild_war_id = v_campaign.guild_war_id
      group by gce.user_id
      having sum(gce.points) > 0
         and exists (
           select 1
           from public.vip_memberships vm
           where vm.user_id = gce.user_id
             and vm.is_active = true
             and (vm.expires_at is null or vm.expires_at > v_war.settled_at)
         )
    ) eligible;

    if v_eligible_count = 0 or v_total_contribution <= 0 then
      update public.guild_vip_campaigns set status = 'cancelled' where id = v_campaign.id;
      continue;
    end if;

    v_index := 0;
    v_distributed := 0;
    for v_row in
      select gce.user_id, sum(gce.points)::numeric(30, 8) as contribution_points
      from public.guild_contribution_events gce
      where gce.guild_war_id = v_campaign.guild_war_id
      group by gce.user_id
      having sum(gce.points) > 0
         and exists (
           select 1
           from public.vip_memberships vm
           where vm.user_id = gce.user_id
             and vm.is_active = true
             and (vm.expires_at is null or vm.expires_at > v_war.settled_at)
         )
      order by sum(gce.points) desc, gce.user_id
    loop
      v_index := v_index + 1;
      if v_index = v_eligible_count then
        v_amount := v_remaining - v_distributed;
      else
        v_amount := trunc(v_remaining * v_row.contribution_points / v_total_contribution, 8);
      end if;
      if v_amount <= 0 then
        continue;
      end if;

      insert into public.guild_vip_campaign_payouts (campaign_id, user_id, contribution_points, amount, currency)
      values (v_campaign.id, v_row.user_id, v_row.contribution_points, v_amount, v_pool.currency)
      on conflict (campaign_id, user_id) do nothing;

      if found then
        perform public.reward_pool_deduct(
          v_pool.id, v_amount, 'guild_vip_campaign', v_campaign.id, null,
          'guild-vip-campaign:' || v_campaign.id::text || ':' || v_row.user_id::text
        );
        perform public.wallet_adjust_balance(
          v_row.user_id, v_pool.currency, 'credit', v_amount, 'guild_vip_campaign', v_campaign.id,
          'VIP contributor Guild War campaign',
          'guild-vip-campaign-wallet:' || v_campaign.id::text || ':' || v_row.user_id::text
        );
        v_distributed := v_distributed + v_amount;
        v_paid := v_paid + 1;
      end if;
    end loop;

    update public.guild_vip_campaigns
    set status = 'settled', settled_at = now()
    where id = v_campaign.id;
    v_settled := v_settled + 1;
  end loop;

  return jsonb_build_object('settled_campaigns', v_settled, 'paid_recipients', v_paid);
end;
$$;

revoke execute on function public.settle_due_guild_vip_campaigns() from public;
grant execute on function public.settle_due_guild_vip_campaigns() to service_role;
