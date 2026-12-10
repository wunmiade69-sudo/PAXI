-- ============================================================================
-- PAXI - Automatic Notifications
--
-- Found while investigating: user_notifications/notification_types are
-- fully real (readable UI, real service) but NOTHING in the entire
-- codebase ever automatically inserted into user_notifications - not
-- for referrals, achievements, level ups, or withdrawals. Only the
-- manual admin broadcast built earlier creates any.
--
-- Fixed via small triggers on tables that already record each event
-- (same safe pattern as airdrop points) - no re-editing of the
-- claim/referral/withdrawal functions that have already been patched
-- multiple times this project.
--
-- Deliberately NOT covered: "VIP expiring soon / VIP expired". There is
-- no cron/scheduler anywhere in this codebase, and nothing currently
-- flips vip_memberships.is_active when time simply passes - expiry is
-- computed lazily at read time (is_active AND expires_at > now()).
-- A trigger on is_active flipping to false would misfire on ordinary
-- tier upgrades (which also deactivate the old membership) and
-- wouldn't fire on natural time-based expiry at all. Building this
-- properly needs a scheduled job, which is a separate piece of work -
-- flagged, not faked.
-- ============================================================================

insert into public.notification_types (name, description, default_enabled) values
  ('referral_joined', 'Someone signed up using your referral link', true),
  ('referral_reward', 'You earned a reward from a referral', true),
  ('achievement_unlocked', 'You unlocked an achievement', true),
  ('level_up', 'You leveled up', true),
  ('withdrawal_approved', 'Your withdrawal was approved', true),
  ('withdrawal_rejected', 'Your withdrawal was rejected', true),
  ('withdrawal_completed', 'Your withdrawal was sent', true),
  ('secret_code_redeemed', 'You redeemed a secret code', true)
on conflict (name) do nothing;

create or replace function public.create_notification(
  p_user_id uuid,
  p_type_name text,
  p_title text,
  p_body text,
  p_metadata jsonb default '{}'::jsonb
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_type_id uuid;
begin
  select id into v_type_id from public.notification_types where name = p_type_name;
  insert into public.user_notifications (user_id, notification_type_id, title, body, metadata)
  values (p_user_id, v_type_id, p_title, p_body, p_metadata);
end;
$$;

grant execute on function public.create_notification(uuid, text, text, text, jsonb) to service_role;

-- ----------------------------------------------------------------------------
-- Referral joined + referral reward credited
-- ----------------------------------------------------------------------------
create or replace function public.trg_notify_referral_joined() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public.create_notification(
    new.referrer_id, 'referral_joined',
    'New Referral! 🎉', 'Someone joined using your referral link.',
    jsonb_build_object('referral_id', new.id)
  );
  return new;
end; $$;
create trigger trg_referral_relationships_notify_joined after insert on public.referral_relationships
  for each row execute function public.trg_notify_referral_joined();

create or replace function public.trg_notify_referral_validated() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.is_validated = true and old.is_validated = false then
    perform public.create_notification(
      new.referrer_id, 'referral_reward',
      'Referral Reward Earned! 💰', 'Your referral completed onboarding — your reward has been credited.',
      jsonb_build_object('referral_id', new.id)
    );
  end if;
  return new;
end; $$;
create trigger trg_referral_relationships_notify_validated after update on public.referral_relationships
  for each row execute function public.trg_notify_referral_validated();

-- ----------------------------------------------------------------------------
-- Achievement unlocked
-- ----------------------------------------------------------------------------
create or replace function public.trg_notify_achievement_unlocked() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_achievement_name text;
begin
  if new.unlocked_at is not null and old.unlocked_at is null then
    select name into v_achievement_name from public.achievements where id = new.achievement_id;
    perform public.create_notification(
      new.user_id, 'achievement_unlocked',
      'Achievement Unlocked! 🏅', coalesce(v_achievement_name, 'A new achievement') || ' is ready to claim.',
      jsonb_build_object('achievement_id', new.achievement_id)
    );
  end if;
  return new;
end; $$;
create trigger trg_user_achievements_notify after update on public.user_achievements
  for each row execute function public.trg_notify_achievement_unlocked();

-- ----------------------------------------------------------------------------
-- Level up (user_level_ups is already an append-only log of this exact event)
-- ----------------------------------------------------------------------------
create or replace function public.trg_notify_level_up() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public.create_notification(
    new.user_id, 'level_up',
    'Level Up! ⚡', 'You reached level ' || new.new_level || '.',
    jsonb_build_object('new_level', new.new_level, 'previous_level', new.previous_level)
  );
  return new;
end; $$;
create trigger trg_user_level_ups_notify after insert on public.user_level_ups
  for each row execute function public.trg_notify_level_up();

-- ----------------------------------------------------------------------------
-- Withdrawal status changes (approved / rejected / completed)
-- ----------------------------------------------------------------------------
create or replace function public.trg_notify_withdrawal_status() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = old.status then
    return new;
  end if;

  if new.status = 'approved' then
    perform public.create_notification(
      new.user_id, 'withdrawal_approved',
      'Withdrawal Approved 👍', 'Your withdrawal of ' || new.net_amount || ' ' || upper(new.currency::text) || ' was approved and will be sent soon.',
      jsonb_build_object('withdrawal_id', new.id)
    );
  elsif new.status = 'rejected' then
    perform public.create_notification(
      new.user_id, 'withdrawal_rejected',
      'Withdrawal Rejected', coalesce('Reason: ' || new.rejection_reason, 'Your withdrawal was rejected and the funds have been refunded.'),
      jsonb_build_object('withdrawal_id', new.id)
    );
  elsif new.status = 'completed' then
    perform public.create_notification(
      new.user_id, 'withdrawal_completed',
      'Withdrawal Sent! ✅', 'Your withdrawal of ' || new.net_amount || ' ' || upper(new.currency::text) || ' has been sent.',
      jsonb_build_object('withdrawal_id', new.id, 'tx_hash', new.tx_hash)
    );
  end if;

  return new;
end; $$;
create trigger trg_withdrawal_requests_notify after update on public.withdrawal_requests
  for each row execute function public.trg_notify_withdrawal_status();
