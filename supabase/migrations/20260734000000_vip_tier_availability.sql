-- vip_memberships is locked to "view your own only", so the client can't
-- count active holders per tier directly. This SECURITY DEFINER function
-- exposes just the aggregate (no user identities) so the VIP page can
-- show slot availability and the purchase button can grey out proactively
-- instead of only failing after checkout.
create or replace function public.get_vip_tier_availability()
returns table (
  vip_tier_id uuid,
  code text,
  max_slots int,
  active_holders bigint,
  slots_remaining int
)
language sql
stable
security definer
set search_path = public
as $$
  select
    vt.id as vip_tier_id,
    vt.code,
    vt.max_slots,
    coalesce(count(vm.id), 0) as active_holders,
    case when vt.max_slots is null then null
         else greatest(vt.max_slots - coalesce(count(vm.id), 0)::int, 0) end as slots_remaining
  from public.vip_tiers vt
  left join public.vip_memberships vm
    on vm.vip_tier_id = vt.id
    and vm.is_active = true
    and (vm.expires_at is null or vm.expires_at > now())
  where vt.is_active = true
  group by vt.id, vt.code, vt.max_slots;
$$;

grant execute on function public.get_vip_tier_availability() to authenticated;
