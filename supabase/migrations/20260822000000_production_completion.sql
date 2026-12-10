-- PAXI Production Completion Sprint
-- Additive only: no existing UI contracts, balances, reward engines, or payout rules are duplicated.
-- This migration supplies the scheduled-job primitives used by the existing paxi-alerts worker.

-- -----------------------------------------------------------------------------
-- VIP expiry
-- -----------------------------------------------------------------------------
-- Time itself does not fire PostgreSQL triggers. The existing alert worker calls
-- this service-role-only function on a schedule. Historical memberships remain
-- intact; only the active flag is transitioned once the server clock reaches
-- expires_at.
create or replace function public.expire_vip_memberships(
  p_now timestamptz default now()
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_expired_count integer;
begin
  update public.vip_memberships
  set is_active = false
  where is_active = true
    and expires_at is not null
    and expires_at <= coalesce(p_now, now());

  get diagnostics v_expired_count = row_count;

  return jsonb_build_object(
    'expired_count', v_expired_count,
    'processed_at', coalesce(p_now, now())
  );
end;
$$;

revoke all on function public.expire_vip_memberships(timestamptz) from public, anon, authenticated;
grant execute on function public.expire_vip_memberships(timestamptz) to service_role;

comment on function public.expire_vip_memberships(timestamptz) is
  'Transitions expired VIP memberships to inactive using server time. Safe to run repeatedly.';

-- -----------------------------------------------------------------------------
-- Guild Wars settlement
-- -----------------------------------------------------------------------------
-- The previous implementation referenced obsolete guild_scores/adjust_user_points
-- objects and a hard-coded prize pool. This replacement uses the live Guild Wars
-- tables, the configured prize_pool_tokens value, contribution events, and the
-- canonical wallet ledger. The existing product split is retained: 50% / 30% /
-- 20% for the top three guilds. No prize is created when the configured pool is 0.
create or replace function public.settle_guild_war_prizes(p_guild_war_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_war public.guild_wars;
  v_score record;
  v_member record;
  v_payout_id uuid;
  v_rank integer := 0;
  v_guild_prize numeric(30, 8);
  v_member_prize numeric(30, 8);
  v_guild_contribution numeric(30, 4);
  v_pool numeric(30, 8);
  v_settled_count integer := 0;
  v_guild_count integer := 0;
begin
  select * into v_war
  from public.guild_wars
  where id = p_guild_war_id
  for update;

  if not found then
    raise exception 'Guild war not found';
  end if;

  if v_war.status = 'settled' then
    return jsonb_build_object(
      'success', true,
      'already_settled', true,
      'settled_recipients', 0
    );
  end if;

  if v_war.status = 'cancelled' then
    return jsonb_build_object(
      'success', true,
      'cancelled', true,
      'settled_recipients', 0
    );
  end if;

  if v_war.week_end > current_date then
    raise exception 'Guild war has not ended yet';
  end if;

  v_pool := coalesce(v_war.prize_pool_tokens, 0);

  for v_score in
    select guild_id, score_points
    from public.guild_war_scores
    where guild_war_id = p_guild_war_id
      and score_points > 0
    order by score_points desc, guild_id asc
    limit 3
  loop
    v_rank := v_rank + 1;
    v_guild_count := v_guild_count + 1;
    v_guild_prize := floor((v_pool * case
      when v_rank = 1 then 0.50
      when v_rank = 2 then 0.30
      else 0.20
    end) * 100000000)::numeric / 100000000;

    update public.guild_war_scores
    set rank = v_rank,
        prize_tokens = v_guild_prize,
        updated_at = now()
    where guild_war_id = p_guild_war_id
      and guild_id = v_score.guild_id;

    select coalesce(sum(gce.contribution_points), 0)
    into v_guild_contribution
    from public.guild_contribution_events gce
    where gce.guild_war_id = p_guild_war_id
      and gce.guild_id = v_score.guild_id;

    if v_guild_contribution <= 0 or v_guild_prize <= 0 then
      continue;
    end if;

    for v_member in
      select gce.user_id, sum(gce.contribution_points)::numeric as contribution_points
      from public.guild_contribution_events gce
      where gce.guild_war_id = p_guild_war_id
        and gce.guild_id = v_score.guild_id
      group by gce.user_id
      order by gce.user_id asc
    loop
      v_member_prize := floor((v_guild_prize
        * (v_member.contribution_points / v_guild_contribution)) * 100000000)::numeric / 100000000;

      if v_member_prize <= 0 then
        continue;
      end if;

      insert into public.guild_war_payouts (
        guild_war_id,
        guild_id,
        user_id,
        rank,
        reward_points,
        reward_tokens,
        claimed
      ) values (
        p_guild_war_id,
        v_score.guild_id,
        v_member.user_id,
        v_rank,
        0,
        v_member_prize,
        false
      )
      on conflict (guild_war_id, guild_id, user_id) do nothing
      returning id into v_payout_id;

      -- A payout row is the idempotency boundary. If a previous transaction had
      -- completed this user, retrying the job cannot credit the wallet twice.
      if v_payout_id is not null then
        perform public.wallet_adjust_balance(
          v_member.user_id,
          'tokens',
          'credit',
          v_member_prize,
          'guild_war_prize',
          p_guild_war_id,
          'Guild Wars prize · rank ' || v_rank,
          'guild_war_prize:' || p_guild_war_id || ':' || v_member.user_id
        );
        v_settled_count := v_settled_count + 1;
      end if;
    end loop;
  end loop;

  update public.guild_wars
  set status = 'settled',
      settled_at = now(),
      updated_at = now()
  where id = p_guild_war_id;

  return jsonb_build_object(
    'success', true,
    'already_settled', false,
    'guilds_ranked', v_guild_count,
    'settled_recipients', v_settled_count,
    'prize_pool_tokens', v_pool
  );
end;
$$;

revoke all on function public.settle_guild_war_prizes(uuid) from public, anon, authenticated;
grant execute on function public.settle_guild_war_prizes(uuid) to service_role;

comment on function public.settle_guild_war_prizes(uuid) is
  'Settles one ended Guild War using its configured prize pool and the canonical token wallet ledger; safe to retry.';

-- One reusable scheduler entry point. The existing alert worker is the only
-- caller; this function merely discovers ended wars and delegates to the
-- idempotent settlement primitive above.
create or replace function public.settle_due_guild_wars()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_war record;
  v_result jsonb;
  v_results jsonb[] := array[]::jsonb[];
  v_settled_count integer := 0;
begin
  for v_war in
    select id
    from public.guild_wars
    where status in ('active', 'scheduled')
      and week_end <= current_date
    order by week_end asc, id asc
    for update skip locked
  loop
    v_result := public.settle_guild_war_prizes(v_war.id);
    v_results := array_append(v_results, jsonb_build_object('guild_war_id', v_war.id, 'result', v_result));
    v_settled_count := v_settled_count + 1;
  end loop;

  return jsonb_build_object(
    'processed_wars', v_settled_count,
    'results', to_jsonb(v_results)
  );
end;
$$;

revoke all on function public.settle_due_guild_wars() from public, anon, authenticated;
grant execute on function public.settle_due_guild_wars() to service_role;

comment on function public.settle_due_guild_wars() is
  'Discovers ended Guild Wars and delegates settlement to the idempotent payout function.';
