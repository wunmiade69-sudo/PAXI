-- ============================================================================
-- PAXI - Events (2x XP, 2x Mining, etc.)
--
-- Deliberately reuses booster_effect_type rather than a new enum, and
-- deliberately does NOT redefine claim_mining_session / spin_wheel_spin
-- again (both have already been redefined 2-3 times this project and
-- each redefinition has been a real risk of reintroducing a bug).
-- Instead, get_active_booster_multiplier() - which those functions
-- already call - is extended to also fold in any currently-active event
-- for the same effect type. Every call site stays untouched.
--
-- Scope note: only effect types that already flow through that function
-- are covered here - mining_rate, xp_rate, spin_luck, reward_rate.
-- "2x Referrals" and "2x Tickets" from the original spec would need the
-- referral/ticket-drop code touched directly, which isn't done here -
-- flagged as a follow-up, not silently skipped.
-- ============================================================================

create table public.events (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text,
  effect_type public.booster_effect_type not null,
  multiplier_value numeric(10, 4) not null default 2 check (multiplier_value > 0),

  starts_at timestamptz not null,
  ends_at timestamptz not null,
  is_active boolean not null default true,

  created_by uuid references public.admin_users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint events_valid_window check (ends_at > starts_at)
);

create index idx_events_active_window on public.events (is_active, starts_at, ends_at);

create trigger trg_events_updated_at
  before update on public.events
  for each row execute function public.set_updated_at();

alter table public.events enable row level security;

create policy "active events are readable by authenticated users"
  on public.events for select
  to authenticated
  using (is_active = true);

-- ----------------------------------------------------------------------------
-- get_active_booster_multiplier - now folds in the strongest active
-- event multiplier for the same effect type, on top of the user's own
-- boosters. Same name/signature/callers as before; only the body grew.
-- ----------------------------------------------------------------------------
create or replace function public.get_active_booster_multiplier(
  p_user_id uuid,
  p_effect_type public.booster_effect_type
)
returns numeric
language sql
stable
security definer
set search_path = public
as $$
  select
    coalesce(
      (select max(b.effect_value)
       from public.user_boosters ub
       join public.boosters b on b.id = ub.booster_id
       where ub.user_id = p_user_id
         and ub.is_active = true
         and b.effect_type = p_effect_type
         and (ub.expires_at is null or ub.expires_at > now())),
      1
    )
    *
    coalesce(
      (select max(e.multiplier_value)
       from public.events e
       where e.effect_type = p_effect_type
         and e.is_active = true
         and now() between e.starts_at and e.ends_at),
      1
    );
$$;

grant execute on function public.get_active_booster_multiplier(uuid, public.booster_effect_type) to service_role;
