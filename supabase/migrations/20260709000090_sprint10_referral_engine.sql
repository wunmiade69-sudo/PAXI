-- ============================================================================
-- PAXI Sprint 10 - Referral Engine, Lucky Draw & Jackpot
-- Part 1: Referral Engine
-- ============================================================================

-- ----------------------------------------------------------------------------
-- create_referral_code
-- Generates a unique referral code for a user if one doesn't exist.
-- ----------------------------------------------------------------------------
create or replace function public.create_referral_code(
  p_user_id uuid
)
returns public.referral_codes
language plpgsql
security definer
set search_path = public
as $$
declare
  v_code text;
  v_referral_code public.referral_codes;
begin
  select * into v_referral_code from public.referral_codes where user_id = p_user_id;

  if v_referral_code.id is not null then
    return v_referral_code;
  end if;

  loop
    v_code := array_to_string(array(
      select substr(
        'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789',
        (random() * 36 + 1)::integer, 1
      ) from generate_series(1, 8)
    ), 
    '');
    exit when not exists (select 1 from public.referral_codes where code = v_code);
  end loop;

  insert into public.referral_codes (user_id, code)
  values (p_user_id, v_code)
  returning * into v_referral_code;

  return v_referral_code;
end;
$$;

revoke execute on function public.create_referral_code(uuid) from public;
grant execute on function public.create_referral_code(uuid) to service_role;

-- ----------------------------------------------------------------------------
-- track_referral
-- Links a new user (referee) to an existing referrer via a referral code.
-- This function is intended to be called during user onboarding/registration.
-- ----------------------------------------------------------------------------
create or replace function public.track_referral(
  p_referee_id uuid,
  p_referral_code text
)
returns public.referral_relationships
language plpgsql
security definer
set search_path = public
as $$
declare
  v_referrer_code public.referral_codes;
  v_referral_relationship public.referral_relationships;
begin
  -- Find the referrer's code
  select * into v_referrer_code from public.referral_codes
  where code = p_referral_code;

  if not found then
    raise exception 'Referral code % not found.', p_referral_code;
  end if;

  if v_referrer_code.user_id = p_referee_id then
    raise exception 'Users cannot refer themselves.';
  end if;

  -- Check if the referee already has a referrer
  if exists (select 1 from public.referral_relationships where referee_id = p_referee_id) then
    raise exception 'User % has already been referred.', p_referee_id;
  end if;

  -- Create the referral relationship
  insert into public.referral_relationships (referrer_id, referee_id, referral_code_id)
  values (v_referrer_code.user_id, p_referee_id, v_referrer_code.id)
  returning * into v_referral_relationship;

  -- Log analytics event for new referral
  perform public.log_analytics_event(
    'referral_tracked',
    p_referee_id,
    jsonb_build_object(
      'referrer_id', v_referrer_code.user_id,
      'referral_code', p_referral_code
    )
  );

  return v_referral_relationship;
end;
$$;

revoke execute on function public.track_referral(uuid, text) from public;
grant execute on function public.track_referral(uuid, text) to service_role;

-- Add is_validated and validated_at to referral_relationships
ALTER TABLE public.referral_relationships
ADD COLUMN is_validated BOOLEAN NOT NULL DEFAULT FALSE,
ADD COLUMN validated_at TIMESTAMPTZ;

-- Create a new table for referral onboarding task configuration
CREATE TABLE public.referral_onboarding_tasks_config (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  task_code TEXT NOT NULL UNIQUE, -- e.g., 'complete_profile', 'first_mining_session'
  description TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_referral_onboarding_tasks_config_updated_at
  BEFORE UPDATE ON public.referral_onboarding_tasks_config
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.referral_onboarding_tasks_config ENABLE ROW LEVEL SECURITY;

CREATE POLICY "referral onboarding tasks config is readable by authenticated users"
  ON public.referral_onboarding_tasks_config FOR SELECT
  TO authenticated
  USING (is_active = TRUE);

-- Table to track referee's completion of onboarding tasks
CREATE TABLE public.referee_onboarding_progress (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  referee_id UUID NOT NULL REFERENCES public.users (id) ON DELETE CASCADE,
  task_id UUID NOT NULL REFERENCES public.referral_onboarding_tasks_config (id),
  completed_at TIMESTAMPTZ NOT NULL DEFAULT now(),

  UNIQUE (referee_id, task_id)
);

CREATE INDEX idx_referee_onboarding_progress_referee_id ON public.referee_onboarding_progress (referee_id);

ALTER TABLE public.referee_onboarding_progress ENABLE ROW LEVEL SECURITY;

CREATE POLICY "users can view their own referee onboarding progress"
  ON public.referee_onboarding_progress FOR SELECT
  TO authenticated
  USING (referee_id = public.current_user_id());

-- Function to report completion of an onboarding task by a referee
CREATE OR REPLACE FUNCTION public.report_referee_onboarding_task_completion(
  p_referee_id UUID,
  p_task_code TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_task_id UUID;
BEGIN
  SELECT id INTO v_task_id FROM public.referral_onboarding_tasks_config WHERE task_code = p_task_code AND is_active = TRUE;

  IF v_task_id IS NULL THEN
    RAISE EXCEPTION 'Onboarding task % not found or inactive.', p_task_code;
  END IF;

  INSERT INTO public.referee_onboarding_progress (referee_id, task_id)
  VALUES (p_referee_id, v_task_id)
  ON CONFLICT (referee_id, task_id) DO NOTHING;

  -- After reporting a task, attempt to validate the referral
  PERFORM public.validate_referral_and_grant_reward(p_referee_id);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.report_referee_onboarding_task_completion(UUID, TEXT) FROM public;
GRANT EXECUTE ON FUNCTION public.report_referee_onboarding_task_completion(UUID, TEXT) TO service_role;

-- Function to validate referral and grant reward
CREATE OR REPLACE FUNCTION public.validate_referral_and_grant_reward(
  p_referee_id UUID
)
RETURNS public.referral_relationships
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_referral public.referral_relationships;
  v_required_tasks_count INT;
  v_completed_tasks_count INT;
  v_referrer_reward_config_id UUID;
  v_referrer_reward_pool_id UUID;
  v_referee_reward_config_id UUID;
  v_referee_reward_pool_id UUID;
  v_referrer_id UUID;
BEGIN
  -- Get referral relationship
  SELECT * INTO v_referral FROM public.referral_relationships
  WHERE referee_id = p_referee_id AND is_validated = FALSE
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN NULL; -- No unvalidated referral for this referee
  END IF;

  -- Check if referee is fully authenticated and active (assuming this is handled by user status)
  -- For now, we assume user is active if they exist and have a referral relationship.
  -- Additional checks can be added here if user status is tracked in public.users.

  -- Count required onboarding tasks
  SELECT COUNT(*) INTO v_required_tasks_count FROM public.referral_onboarding_tasks_config WHERE is_active = TRUE;

  -- Count completed onboarding tasks by the referee
  SELECT COUNT(*) INTO v_completed_tasks_count FROM public.referee_onboarding_progress WHERE referee_id = p_referee_id;

  -- Check if required tasks are completed (configurable: at least 2-3 tasks)
  -- For now, let's assume a minimum of 2 tasks are required.
  IF v_completed_tasks_count < 2 OR v_completed_tasks_count < v_required_tasks_count THEN
    RETURN NULL; -- Not enough tasks completed yet
  END IF;

  -- Mark referral as validated
  UPDATE public.referral_relationships
  SET is_validated = TRUE, validated_at = now()
  WHERE id = v_referral.id
  RETURNING * INTO v_referral;

  -- Grant referral rewards (referrer and referee)
  -- Fetch reward configurations for referrer and referee from a new config table or existing reward_config
  -- For simplicity, let's assume direct rewards are configured in referral_milestone_config for 1 referral
  SELECT reward_config_id INTO v_referrer_reward_config_id FROM public.referral_milestone_config WHERE milestone_count = 1 AND is_active = TRUE;
  -- Assuming reward_pool_id is also available in referral_milestone_config or a similar table
  -- For now, using a placeholder for reward_pool_id
  v_referrer_reward_pool_id := (SELECT id FROM public.reward_pools WHERE category = 'referral' AND currency = 'usdt' LIMIT 1);

  IF v_referrer_reward_config_id IS NOT NULL AND v_referrer_reward_pool_id IS NOT NULL THEN
    PERFORM public.grant_reward(
      v_referral.referrer_id,
      v_referrer_reward_config_id,
      v_referrer_reward_pool_id,
      'referral_direct',
      v_referral.id,
      'referral_direct_reward:' || v_referral.id
    );
  END IF;

  -- Referee reward (if any, can be configured similarly)
  -- For now, let's assume no direct referee reward for simplicity, but the structure is here.

  -- Report achievement event for referral milestones
  PERFORM public.report_achievement_event(v_referral.referrer_id, 'referral_milestone_count', 1, 'increment');

  -- Log analytics event for valid referral
  PERFORM public.log_analytics_event(
    'referral_validated',
    p_referee_id,
    jsonb_build_object(
      'referrer_id', v_referral.referrer_id,
      'referral_id', v_referral.id
    )
  );

  RETURN v_referral;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.validate_referral_and_grant_reward(UUID) FROM public;
GRANT EXECUTE ON FUNCTION public.validate_referral_and_grant_reward(UUID) TO service_role;

-- Update telegram-auth to call track_referral on new user creation
-- This requires modifying the telegram-auth Edge Function, not directly in SQL migration.
-- The Edge Function will need to extract referral code from request (e.g., query param) and pass it to track_referral.

-- Add a new column to public.users to store the referral code used during registration
ALTER TABLE public.users
ADD COLUMN referred_by_code TEXT;

-- Update the handle_new_user function to call create_referral_code
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.wallets (user_id) VALUES (NEW.id);
  INSERT INTO public.user_xp (user_id) VALUES (NEW.id);
  INSERT INTO public.user_trust_profiles (user_id) VALUES (NEW.id);
  PERFORM public.create_referral_code(NEW.id); -- Create referral code for the new user

  -- If the new user was referred, track the referral
  IF NEW.referred_by_code IS NOT NULL THEN
    PERFORM public.track_referral(NEW.id, NEW.referred_by_code);
  END IF;

  RETURN NEW;
END;
$$;

-- Recreate the trigger to use the updated handle_new_user function
DROP TRIGGER IF EXISTS trg_users_provision_on_insert ON public.users;
CREATE TRIGGER trg_users_provision_on_insert
AFTER INSERT ON public.users
FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

