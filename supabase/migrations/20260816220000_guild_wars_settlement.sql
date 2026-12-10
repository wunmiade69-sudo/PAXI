-- Add weekly Guild Wars prize settlement and distribution logic using public.users
create table if not exists public.guild_war_payouts (
  id uuid default gen_random_uuid() primary key,
  guild_war_id uuid references public.guild_wars(id) on delete cascade not null,
  guild_id uuid references public.guilds(id) on delete cascade not null,
  user_id uuid references public.users(id) on delete cascade not null,
  rank integer not null,
  reward_points bigint not null default 0,
  reward_tokens numeric(18,4) not null default 0,
  claimed boolean not null default false,
  created_at timestamptz default now() not null,
  unique (guild_war_id, guild_id, user_id)
);

alter table public.guild_war_payouts enable row level security;

create policy "Users can view own guild war payouts"
  on public.guild_war_payouts for select
  using (user_id = auth.uid());

create or replace function public.settle_guild_war_prizes(p_guild_war_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_war public.guild_wars;
  v_score record;
  v_rank integer := 0;
  v_total_pool bigint := 50000;
  v_guild_share numeric;
  v_member record;
  v_member_share bigint;
  v_settled_count integer := 0;
begin
  select * into v_war from public.guild_wars where id = p_guild_war_id;
  if not found then
    raise exception 'Guild war not found';
  end if;

  if v_war.status = 'settled' then
    return jsonb_build_object('success', true, 'message', 'Already settled');
  end if;

  for v_score in 
    select guild_id, score_points 
    from public.guild_war_scores 
    where guild_id is not null and score_points > 0
    order by score_points desc
    limit 10
  loop
    v_rank := v_rank + 1;
    v_guild_share := case 
      when v_rank = 1 then 0.50
      when v_rank = 2 then 0.30
      when v_rank = 3 then 0.20
      else 0.05
    end;

    declare
      v_prize_pool bigint := floor(v_total_pool * v_guild_share)::bigint;
      v_guild_total_contrib bigint;
    begin
      select coalesce(sum(score_points), 0) into v_guild_total_contrib
      from public.guild_scores
      where guild_id = v_score.guild_id;

      if v_guild_total_contrib <= 0 then
        v_guild_total_contrib := 1;
      end if;

      for v_member in
        select user_id, score_points
        from public.guild_members
        where guild_id = v_score.guild_id
      loop
        v_member_share := floor(v_prize_pool * (v_member.score_points::numeric / v_guild_total_contrib::numeric))::bigint;
        if v_member_share > 0 then
          insert into public.guild_war_payouts (guild_war_id, guild_id, user_id, rank, reward_points, claimed)
          values (p_guild_war_id, v_score.guild_id, v_member.user_id, v_rank, v_member_share, false)
          on conflict (guild_war_id, guild_id, user_id) do update
          set reward_points = excluded.reward_points;

          perform public.adjust_user_points(v_member.user_id, v_member_share, 'guild_war_prize', p_guild_war_id);
          v_settled_count := v_settled_count + 1;
        end if;
      end loop;
    end;
  end loop;

  update public.guild_wars
  set status = 'settled', updated_at = now()
  where id = p_guild_war_id;

  return jsonb_build_object('success', true, 'settled_recipients', v_settled_count);
end;
$$;

revoke all on function public.settle_guild_war_prizes(uuid) from public;
grant execute on function public.settle_guild_war_prizes(uuid) to service_role, authenticated;

comment on function public.settle_guild_war_prizes(uuid) is 'Calculates weekly Guild Wars rankings, allocates prize pool shares to contributing guild members, and credits wallets atomically.';
