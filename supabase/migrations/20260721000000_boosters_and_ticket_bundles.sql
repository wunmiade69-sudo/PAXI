-- ============================================================================
-- PAXI - Booster System
--
-- boosters       : the admin-managed catalog (price, image, what it does).
-- user_boosters  : who owns/has-active which booster and until when.
-- purchase_booster(): debits the wallet and activates one, following the
--                      same idempotent wallet_adjust_balance pattern as
--                      buy_marketplace_item / purchase_vip_tier.
--
-- NOTE ON EFFECT APPLICATION: this migration defines and sells boosters
-- and lets the app read "what boosts does this user currently have",
-- but does not yet change mining-claim / spin-execute math to apply
-- effect_value. That's a follow-up: each of those functions needs to
-- look up public.get_active_booster_multiplier(user_id, effect_type)
-- (added below) and factor it in.
-- ============================================================================

create type public.booster_effect_type as enum (
  'mining_rate',        -- multiplies mining reward amount
  'xp_rate',             -- multiplies XP earned
  'spin_luck',           -- shifts spin wheel odds toward better rewards
  'lucky_draw_ticket',   -- grants bonus lucky draw ticket(s) on activation
  'reward_rate'          -- generic multiplier for points/task rewards
);

create table public.boosters (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  description text,
  image_url text,

  effect_type public.booster_effect_type not null,
  effect_value numeric(10, 4) not null default 1, -- e.g. 1.5 = +50%; for lucky_draw_ticket, number of tickets granted
  duration_minutes int, -- null = instant/one-time effect (e.g. ticket grant), not a timed buff

  price_amount numeric(30, 8) not null check (price_amount >= 0),
  price_currency public.currency_type not null default 'usdt',

  is_active boolean not null default true,   -- purchasable at all
  is_featured boolean not null default false, -- shown as a promo banner on Home
  promo_starts_at timestamptz,
  promo_ends_at timestamptz,
  sort_order int not null default 0,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index idx_boosters_active on public.boosters (is_active);
create index idx_boosters_featured on public.boosters (is_featured, promo_starts_at, promo_ends_at);

create trigger trg_boosters_updated_at
  before update on public.boosters
  for each row execute function public.set_updated_at();

alter table public.boosters enable row level security;

create policy "active boosters are readable by authenticated users"
  on public.boosters for select
  to authenticated
  using (is_active = true);

-- ----------------------------------------------------------------------------
-- user_boosters
-- One row per purchase/activation. A user can stack multiple of the same
-- booster (e.g. buy 2x Mining Booster back to back); each is tracked
-- separately so expiry is predictable.
-- ----------------------------------------------------------------------------
create table public.user_boosters (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  booster_id uuid not null references public.boosters (id),

  activated_at timestamptz not null default now(),
  expires_at timestamptz, -- null = instant effect already applied, nothing ongoing
  is_active boolean not null default true,

  payment_reference_type text not null default 'booster_purchase',
  payment_reference_id uuid,

  created_at timestamptz not null default now()
);

create index idx_user_boosters_user_active on public.user_boosters (user_id, is_active, expires_at);

alter table public.user_boosters enable row level security;

create policy "users can view their own boosters"
  on public.user_boosters for select
  to authenticated
  using (user_id = public.current_user_id());

-- ----------------------------------------------------------------------------
-- purchase_booster
-- ----------------------------------------------------------------------------
create or replace function public.purchase_booster(
  p_user_id uuid,
  p_booster_id uuid,
  p_idempotency_key text
)
returns public.user_boosters
language plpgsql
security definer
set search_path = public
as $$
declare
  v_claim_id uuid;
  v_existing jsonb;
  v_booster public.boosters;
  v_expires_at timestamptz;
  v_result public.user_boosters;
begin
  v_claim_id := public.claim_idempotency_key('booster_purchase', p_idempotency_key, p_user_id);
  if v_claim_id is null then
    v_existing := public.get_idempotent_result('booster_purchase', p_idempotency_key);
    if v_existing is null then
      raise exception 'Booster purchase % is already being processed', p_idempotency_key;
    end if;
    select * into v_result from public.user_boosters where id = (v_existing ->> 'id')::uuid;
    return v_result;
  end if;

  select * into v_booster
  from public.boosters
  where id = p_booster_id and is_active = true
  for update;

  if not found then
    raise exception 'Booster % not found or inactive.', p_booster_id;
  end if;

  perform public.wallet_adjust_balance(
    p_user_id,
    v_booster.price_currency,
    'debit',
    v_booster.price_amount,
    'booster_purchase',
    v_claim_id,
    'Booster purchase: ' || v_booster.name,
    p_idempotency_key || ':wallet_debit'
  );

  v_expires_at := case when v_booster.duration_minutes is null then null
                        else now() + make_interval(mins => v_booster.duration_minutes) end;

  insert into public.user_boosters (
    id, user_id, booster_id, activated_at, expires_at, is_active,
    payment_reference_type, payment_reference_id
  ) values (
    v_claim_id, p_user_id, p_booster_id, now(), v_expires_at, true,
    'booster_purchase', v_claim_id
  )
  returning * into v_result;

  -- Instant effect: grant lucky draw ticket credit right away.
  if v_booster.effect_type = 'lucky_draw_ticket' then
    insert into public.lucky_draw_ticket_credits (user_id, quantity, source_type, source_id)
    values (p_user_id, greatest(1, round(v_booster.effect_value)::int), 'booster_purchase', v_claim_id);
  end if;

  update public.idempotency_keys
  set result = jsonb_build_object('id', v_result.id)
  where id = v_claim_id;

  return v_result;
end;
$$;

revoke execute on function public.purchase_booster(uuid, uuid, text) from public;
grant execute on function public.purchase_booster(uuid, uuid, text) to service_role;

-- ----------------------------------------------------------------------------
-- get_active_booster_multiplier
-- Helper other RPCs (mining-claim, spin-execute, etc.) can call to fold
-- in the strongest currently-active multiplier for a given effect type.
-- Returns 1 (no-op) if the user has no active booster of that type.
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
  select coalesce(max(b.effect_value), 1)
  from public.user_boosters ub
  join public.boosters b on b.id = ub.booster_id
  where ub.user_id = p_user_id
    and ub.is_active = true
    and b.effect_type = p_effect_type
    and (ub.expires_at is null or ub.expires_at > now());
$$;

grant execute on function public.get_active_booster_multiplier(uuid, public.booster_effect_type) to service_role;

-- ============================================================================
-- Lucky Draw ticket credits (a spendable balance of tickets, separate from
-- any one draw's entry_cost_amount) - so tickets won from mystery boxes,
-- spins, or bought in bundles can be spent entering ANY active draw.
-- ============================================================================
create table public.lucky_draw_ticket_credits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  quantity int not null, -- positive = granted, negative = spent
  source_type text not null, -- 'ticket_bundle_purchase' | 'mystery_box' | 'spin' | 'booster_purchase' | 'lucky_draw_entry'
  source_id uuid,
  created_at timestamptz not null default now()
);

create index idx_lucky_draw_ticket_credits_user on public.lucky_draw_ticket_credits (user_id, created_at desc);

alter table public.lucky_draw_ticket_credits enable row level security;

create policy "users can view their own ticket credit history"
  on public.lucky_draw_ticket_credits for select
  to authenticated
  using (user_id = public.current_user_id());

create or replace function public.get_lucky_draw_ticket_balance(p_user_id uuid)
returns int
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(sum(quantity), 0)::int
  from public.lucky_draw_ticket_credits
  where user_id = p_user_id;
$$;

grant execute on function public.get_lucky_draw_ticket_balance(uuid) to service_role, authenticated;

-- ----------------------------------------------------------------------------
-- lucky_draw_ticket_bundles - admin-configured bulk discounts
-- e.g. 10 tickets for $0.90, 50 for $4.50, 100 for $9.00
-- ----------------------------------------------------------------------------
create table public.lucky_draw_ticket_bundles (
  id uuid primary key default gen_random_uuid(),
  quantity int not null check (quantity > 0),
  price_amount numeric(30, 8) not null check (price_amount >= 0),
  price_currency public.currency_type not null default 'usdt',
  is_active boolean not null default true,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_lucky_draw_ticket_bundles_updated_at
  before update on public.lucky_draw_ticket_bundles
  for each row execute function public.set_updated_at();

alter table public.lucky_draw_ticket_bundles enable row level security;

create policy "active ticket bundles are readable by authenticated users"
  on public.lucky_draw_ticket_bundles for select
  to authenticated
  using (is_active = true);

create or replace function public.purchase_ticket_bundle(
  p_user_id uuid,
  p_bundle_id uuid,
  p_idempotency_key text
)
returns public.lucky_draw_ticket_credits
language plpgsql
security definer
set search_path = public
as $$
declare
  v_claim_id uuid;
  v_existing jsonb;
  v_bundle public.lucky_draw_ticket_bundles;
  v_credit public.lucky_draw_ticket_credits;
begin
  v_claim_id := public.claim_idempotency_key('ticket_bundle_purchase', p_idempotency_key, p_user_id);
  if v_claim_id is null then
    v_existing := public.get_idempotent_result('ticket_bundle_purchase', p_idempotency_key);
    if v_existing is null then
      raise exception 'Ticket bundle purchase % is already being processed', p_idempotency_key;
    end if;
    select * into v_credit from public.lucky_draw_ticket_credits where id = (v_existing ->> 'id')::uuid;
    return v_credit;
  end if;

  select * into v_bundle
  from public.lucky_draw_ticket_bundles
  where id = p_bundle_id and is_active = true
  for update;

  if not found then
    raise exception 'Ticket bundle % not found or inactive.', p_bundle_id;
  end if;

  perform public.wallet_adjust_balance(
    p_user_id,
    v_bundle.price_currency,
    'debit',
    v_bundle.price_amount,
    'ticket_bundle_purchase',
    v_claim_id,
    v_bundle.quantity || ' Lucky Draw Tickets',
    p_idempotency_key || ':wallet_debit'
  );

  insert into public.lucky_draw_ticket_credits (id, user_id, quantity, source_type, source_id)
  values (v_claim_id, p_user_id, v_bundle.quantity, 'ticket_bundle_purchase', v_claim_id)
  returning * into v_credit;

  update public.idempotency_keys
  set result = jsonb_build_object('id', v_credit.id)
  where id = v_claim_id;

  return v_credit;
end;
$$;

revoke execute on function public.purchase_ticket_bundle(uuid, uuid, text) from public;
grant execute on function public.purchase_ticket_bundle(uuid, uuid, text) to service_role;
