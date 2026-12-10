-- PAXI Guilds and Guild Wars
-- Additive migration for Paxi season 0. No existing tables or balances are modified.

create table public.guilds (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references public.seasons (id) on delete restrict,
  name text not null check (char_length(trim(name)) between 3 and 32),
  tag text not null check (tag = upper(tag) and char_length(tag) between 2 and 5),
  description text not null default '' check (char_length(description) <= 280),
  leader_user_id uuid not null references public.users (id) on delete restrict,
  member_limit integer not null default 50 check (member_limit between 2 and 200),
  status text not null default 'active' check (status in ('active', 'paused', 'closed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index guilds_season_tag_unique
  on public.guilds (season_id, lower(tag));
create index guilds_season_status_points_idx
  on public.guilds (season_id, status, created_at desc);

create trigger trg_guilds_updated_at
  before update on public.guilds
  for each row execute function public.set_updated_at();

create table public.guild_members (
  guild_id uuid not null references public.guilds (id) on delete cascade,
  user_id uuid not null references public.users (id) on delete cascade,
  role text not null default 'member' check (role in ('leader', 'officer', 'member')),
  contribution_points bigint not null default 0 check (contribution_points >= 0),
  joined_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (guild_id, user_id),
  unique (user_id)
);

create index guild_members_user_idx on public.guild_members (user_id);
create index guild_members_guild_role_idx on public.guild_members (guild_id, role);

create trigger trg_guild_members_updated_at
  before update on public.guild_members
  for each row execute function public.set_updated_at();

create table public.guild_wars (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references public.seasons (id) on delete restrict,
  week_start date not null,
  week_end date not null check (week_end > week_start),
  status text not null default 'scheduled' check (status in ('scheduled', 'active', 'settled', 'cancelled')),
  prize_pool_tokens numeric(30, 8) not null default 0 check (prize_pool_tokens >= 0),
  settled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (season_id, week_start)
);

create index guild_wars_season_status_idx
  on public.guild_wars (season_id, status, week_start desc);

create trigger trg_guild_wars_updated_at
  before update on public.guild_wars
  for each row execute function public.set_updated_at();

create table public.guild_war_scores (
  guild_war_id uuid not null references public.guild_wars (id) on delete cascade,
  guild_id uuid not null references public.guilds (id) on delete cascade,
  score_points bigint not null default 0 check (score_points >= 0),
  rank integer check (rank is null or rank > 0),
  prize_tokens numeric(30, 8) not null default 0 check (prize_tokens >= 0),
  updated_at timestamptz not null default now(),
  primary key (guild_war_id, guild_id)
);

create index guild_war_scores_rank_idx
  on public.guild_war_scores (guild_war_id, rank nulls last, score_points desc);

create trigger trg_guild_war_scores_updated_at
  before update on public.guild_war_scores
  for each row execute function public.set_updated_at();

create table public.guild_messages (
  id uuid primary key default gen_random_uuid(),
  guild_id uuid not null references public.guilds (id) on delete cascade,
  user_id uuid not null references public.users (id) on delete cascade,
  body text not null check (char_length(trim(body)) between 1 and 500),
  created_at timestamptz not null default now()
);

create index guild_messages_guild_created_idx
  on public.guild_messages (guild_id, created_at desc);

alter table public.guilds enable row level security;
alter table public.guild_members enable row level security;
alter table public.guild_wars enable row level security;
alter table public.guild_war_scores enable row level security;
alter table public.guild_messages enable row level security;

create policy guilds_authenticated_read
  on public.guilds for select to authenticated
  using (status <> 'closed');

create policy guild_members_authenticated_read
  on public.guild_members for select to authenticated
  using (true);

create policy guild_wars_authenticated_read
  on public.guild_wars for select to authenticated
  using (true);

create policy guild_war_scores_authenticated_read
  on public.guild_war_scores for select to authenticated
  using (true);

create policy guild_messages_member_read
  on public.guild_messages for select to authenticated
  using (
    exists (
      select 1 from public.guild_members gm
      where gm.guild_id = guild_messages.guild_id
        and gm.user_id = public.current_user_id()
    )
  );

revoke all on public.guilds, public.guild_members, public.guild_wars,
  public.guild_war_scores, public.guild_messages from anon;
grant select on public.guilds, public.guild_members, public.guild_wars,
  public.guild_war_scores, public.guild_messages to authenticated;

create or replace function public.get_guild_board(
  p_season_id uuid,
  p_limit integer default 20
)
returns table (
  id uuid,
  season_id uuid,
  name text,
  tag text,
  description text,
  leader_user_id uuid,
  member_count bigint,
  total_contribution bigint,
  created_at timestamptz
)
language sql
security definer
set search_path = public
stable
as $$
  select
    g.id,
    g.season_id,
    g.name,
    g.tag,
    g.description,
    g.leader_user_id,
    count(gm.user_id)::bigint as member_count,
    coalesce(sum(gm.contribution_points), 0)::bigint as total_contribution,
    g.created_at
  from public.guilds g
  left join public.guild_members gm on gm.guild_id = g.id
  where g.season_id = p_season_id
    and g.status <> 'closed'
  group by g.id
  order by total_contribution desc, g.created_at asc
  limit least(greatest(coalesce(p_limit, 20), 1), 50);
$$;

grant execute on function public.get_guild_board(uuid, integer) to authenticated;

create or replace function public.get_my_guild(p_season_id uuid)
returns table (
  id uuid,
  season_id uuid,
  name text,
  tag text,
  description text,
  leader_user_id uuid,
  member_count bigint,
  member_limit integer,
  my_role text,
  my_contribution bigint,
  created_at timestamptz
)
language sql
security definer
set search_path = public
stable
as $$
  select
    g.id,
    g.season_id,
    g.name,
    g.tag,
    g.description,
    g.leader_user_id,
    (select count(*)::bigint from public.guild_members x where x.guild_id = g.id),
    g.member_limit,
    gm.role,
    gm.contribution_points,
    g.created_at
  from public.guilds g
  join public.guild_members gm on gm.guild_id = g.id
  where g.season_id = p_season_id
    and gm.user_id = public.current_user_id()
    and g.status <> 'closed';
$$;

grant execute on function public.get_my_guild(uuid) to authenticated;

create or replace function public.create_guild(
  p_season_id uuid,
  p_name text,
  p_tag text,
  p_description text default ''
)
returns public.guilds
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := public.current_user_id();
  v_guild public.guilds;
  v_existing_guild uuid;
  v_name text := trim(p_name);
  v_tag text := upper(trim(p_tag));
begin
  if v_user_id is null then raise exception 'authentication required'; end if;
  if not exists (select 1 from public.seasons where id = p_season_id) then
    raise exception 'season not found';
  end if;
  if char_length(v_name) not between 3 and 32 then raise exception 'guild name must be 3-32 characters'; end if;
  if char_length(v_tag) not between 2 and 5 then raise exception 'guild tag must be 2-5 characters'; end if;
  if exists (select 1 from public.guild_members where user_id = v_user_id) then
    raise exception 'user already belongs to a guild';
  end if;

  insert into public.guilds (season_id, name, tag, description, leader_user_id)
  values (p_season_id, v_name, v_tag, left(trim(coalesce(p_description, '')), 280), v_user_id)
  returning * into v_guild;

  perform public.wallet_adjust_balance(
    v_user_id,
    'points'::public.currency_type,
    'debit'::public.ledger_direction,
    1000,
    'guild_creation',
    v_guild.id,
    'Guild creation fee',
    'guild_creation:' || v_guild.id::text
  );

  insert into public.guild_members (guild_id, user_id, role)
  values (v_guild.id, v_user_id, 'leader');

  return v_guild;
exception
  when unique_violation then
    raise exception 'guild tag already exists for this season';
end;
$$;

grant execute on function public.create_guild(uuid, text, text, text) to authenticated;

create or replace function public.join_guild(p_guild_id uuid)
returns public.guild_members
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := public.current_user_id();
  v_guild public.guilds;
  v_member public.guild_members;
begin
  if v_user_id is null then raise exception 'authentication required'; end if;
  select * into v_guild from public.guilds where id = p_guild_id for update;
  if not found or v_guild.status <> 'active' then raise exception 'guild is not available'; end if;
  if exists (select 1 from public.guild_members where user_id = v_user_id) then
    raise exception 'user already belongs to a guild';
  end if;
  if (select count(*) from public.guild_members where guild_id = p_guild_id) >= v_guild.member_limit then
    raise exception 'guild is full';
  end if;

  insert into public.guild_members (guild_id, user_id, role)
  values (p_guild_id, v_user_id, 'member')
  returning * into v_member;
  return v_member;
end;
$$;

grant execute on function public.join_guild(uuid) to authenticated;

create or replace function public.leave_guild(p_guild_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := public.current_user_id();
  v_role text;
begin
  select role into v_role from public.guild_members
  where guild_id = p_guild_id and user_id = v_user_id;
  if v_role is null then raise exception 'guild membership not found'; end if;
  if v_role = 'leader' then raise exception 'leader must transfer leadership before leaving'; end if;
  delete from public.guild_members where guild_id = p_guild_id and user_id = v_user_id;
  return true;
end;
$$;

grant execute on function public.leave_guild(uuid) to authenticated;

create or replace function public.get_guild_wars(
  p_season_id uuid,
  p_limit integer default 10
)
returns table (
  id uuid,
  season_id uuid,
  week_start date,
  week_end date,
  status text,
  prize_pool_tokens numeric,
  guild_id uuid,
  guild_name text,
  guild_tag text,
  score_points bigint,
  rank integer,
  prize_tokens numeric
)
language sql
security definer
set search_path = public
stable
as $$
  select
    w.id,
    w.season_id,
    w.week_start,
    w.week_end,
    w.status,
    w.prize_pool_tokens,
    s.guild_id,
    g.name,
    g.tag,
    coalesce(s.score_points, 0)::bigint,
    s.rank,
    coalesce(s.prize_tokens, 0)
  from public.guild_wars w
  left join public.guild_war_scores s on s.guild_war_id = w.id
  left join public.guilds g on g.id = s.guild_id
  where w.season_id = p_season_id
  order by w.week_start desc, s.rank nulls last, s.score_points desc nulls last
  limit least(greatest(coalesce(p_limit, 10), 1) * 50, 500);
$$;

grant execute on function public.get_guild_wars(uuid, integer) to authenticated;

create or replace function public.get_guild_messages(
  p_guild_id uuid,
  p_limit integer default 50
)
returns table (
  id uuid,
  guild_id uuid,
  user_id uuid,
  body text,
  created_at timestamptz
)
language sql
security definer
set search_path = public
stable
as $$
  select m.id, m.guild_id, m.user_id, m.body, m.created_at
  from public.guild_messages m
  where m.guild_id = p_guild_id
    and exists (
      select 1 from public.guild_members gm
      where gm.guild_id = m.guild_id and gm.user_id = public.current_user_id()
    )
  order by m.created_at desc
  limit least(greatest(coalesce(p_limit, 50), 1), 100);
$$;

grant execute on function public.get_guild_messages(uuid, integer) to authenticated;

create or replace function public.post_guild_message(
  p_guild_id uuid,
  p_body text
)
returns public.guild_messages
language plpgsql
security definer
set search_path = public
as $$
declare
  v_message public.guild_messages;
  v_user_id uuid := public.current_user_id();
  v_body text := trim(p_body);
begin
  if v_user_id is null then raise exception 'authentication required'; end if;
  if char_length(v_body) not between 1 and 500 then raise exception 'message must be 1-500 characters'; end if;
  if not exists (select 1 from public.guild_members where guild_id = p_guild_id and user_id = v_user_id) then
    raise exception 'guild membership required';
  end if;
  insert into public.guild_messages (guild_id, user_id, body)
  values (p_guild_id, v_user_id, v_body)
  returning * into v_message;
  return v_message;
end;
$$;

grant execute on function public.post_guild_message(uuid, text) to authenticated;

revoke insert, update, delete on public.guilds, public.guild_members,
  public.guild_wars, public.guild_war_scores, public.guild_messages from authenticated;

comment on table public.guilds is 'Player syndicates for each PAXI season; creation and membership are RPC-authorized.';
comment on table public.guild_wars is 'Weekly Guild Wars windows; standings are persisted in guild_war_scores.';
comment on function public.create_guild(uuid, text, text, text) is 'Creates a guild and atomically charges the server-authoritative 1,000 PTS creation fee.';
