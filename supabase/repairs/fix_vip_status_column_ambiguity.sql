-- Forward repair for get_my_vip_status; no membership policy or economics change.
-- Reviewed against the live definition on 2026-12-02. Not applied by this file.
-- The OUT parameters is_active and expires_at are PL/pgSQL variables, so every
-- predicate in the lazy-expiry UPDATE must qualify the membership columns.

create or replace function public.get_my_vip_status()
returns table (
  is_active boolean,
  tier_code text,
  tier_name text,
  expires_at timestamptz,
  mining_multiplier numeric,
  xp_multiplier numeric
)
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_user_id uuid := public.current_user_id();
begin
  if v_user_id is null then
    raise exception 'authentication required';
  end if;

  update public.vip_memberships as membership
  set is_active = false
  where membership.user_id = v_user_id
    and membership.is_active = true
    and membership.expires_at is not null
    and membership.expires_at <= now();

  return query
  select
    true,
    tier.code,
    tier.name,
    membership.expires_at,
    tier.mining_multiplier,
    tier.xp_multiplier
  from public.vip_memberships membership
  join public.vip_tiers tier on tier.id = membership.vip_tier_id
  where membership.user_id = v_user_id
    and membership.is_active = true
    and (membership.expires_at is null or membership.expires_at > now())
  order by membership.started_at desc
  limit 1;
end;
$$;

revoke all on function public.get_my_vip_status() from public, anon;
grant execute on function public.get_my_vip_status() to authenticated;

comment on function public.get_my_vip_status() is
  'Returns the caller VIP status after server-time lazy expiry of stale memberships.';
