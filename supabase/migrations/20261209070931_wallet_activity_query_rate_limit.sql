CREATE TABLE IF NOT EXISTS public.wallet_activity_query_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS wallet_activity_query_user_created_idx
  ON public.wallet_activity_query_events (user_id, created_at DESC);
ALTER TABLE public.wallet_activity_query_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.wallet_activity_query_events FROM anon, authenticated;
GRANT ALL ON public.wallet_activity_query_events TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.wallet_activity_query_events_id_seq TO service_role;

CREATE OR REPLACE FUNCTION public.consume_wallet_activity_query_limit(p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_minute_count integer;
  v_minute_oldest timestamptz;
  v_day_count integer;
  v_day_oldest timestamptz;
  v_retry integer;
BEGIN
  IF p_user_id IS NULL THEN
    RETURN jsonb_build_object('allowed', false, 'reason', 'invalid_user');
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('paxi-wallet-activity:' || p_user_id::text, 0));
  DELETE FROM public.wallet_activity_query_events
    WHERE user_id = p_user_id AND created_at < now() - interval '48 hours';

  SELECT count(*)::integer, min(created_at)
    INTO v_minute_count, v_minute_oldest
    FROM public.wallet_activity_query_events
    WHERE user_id = p_user_id AND created_at > now() - interval '1 minute';
  IF v_minute_count >= 10 THEN
    v_retry := GREATEST(1, CEIL(EXTRACT(EPOCH FROM (v_minute_oldest + interval '1 minute' - now())))::integer);
    RETURN jsonb_build_object('allowed', false, 'reason', 'minute_limit', 'retryAfterSeconds', v_retry, 'limit', 10);
  END IF;

  SELECT count(*)::integer, min(created_at)
    INTO v_day_count, v_day_oldest
    FROM public.wallet_activity_query_events
    WHERE user_id = p_user_id AND created_at > now() - interval '24 hours';
  IF v_day_count >= 200 THEN
    v_retry := GREATEST(1, CEIL(EXTRACT(EPOCH FROM (v_day_oldest + interval '24 hours' - now())))::integer);
    RETURN jsonb_build_object('allowed', false, 'reason', 'daily_limit', 'retryAfterSeconds', v_retry, 'limit', 200);
  END IF;

  INSERT INTO public.wallet_activity_query_events (user_id) VALUES (p_user_id);
  RETURN jsonb_build_object('allowed', true, 'minuteRemaining', 9 - v_minute_count, 'dailyRemaining', 199 - v_day_count);
END;
$$;

REVOKE ALL ON FUNCTION public.consume_wallet_activity_query_limit(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_wallet_activity_query_limit(uuid) TO service_role;
