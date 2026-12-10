CREATE OR REPLACE FUNCTION public.consume_wallet_activity_query_limit_personal(p_user_id uuid)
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
  v_global_last timestamptz;
  v_retry integer;
BEGIN
  IF p_user_id IS NULL THEN
    RETURN jsonb_build_object('allowed', false, 'reason', 'invalid_user');
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('paxi-wallet-activity:' || p_user_id::text, 0));
  PERFORM pg_advisory_xact_lock(hashtextextended('paxi-wallet-activity-global', 0));
  DELETE FROM public.wallet_activity_query_events WHERE created_at < now() - interval '8 days';

  -- Shared one-batch-per-second gate keeps two parallel API requests below
  -- the personal free key's 10 requests/second provider limit.
  SELECT max(created_at) INTO v_global_last
    FROM public.wallet_activity_query_events
    WHERE query_type = 'history' AND created_at > now() - interval '1 second';
  IF v_global_last IS NOT NULL THEN
    v_retry := GREATEST(1, CEIL(EXTRACT(EPOCH FROM (v_global_last + interval '1 second' - now())))::integer);
    RETURN jsonb_build_object('allowed', false, 'reason', 'global_explorer_rate_limit', 'retryAfterSeconds', v_retry);
  END IF;

  SELECT count(*)::integer, min(created_at) INTO v_minute_count, v_minute_oldest
    FROM public.wallet_activity_query_events
    WHERE user_id = p_user_id AND query_type = 'history' AND created_at > now() - interval '1 minute';
  IF v_minute_count >= 10 THEN
    v_retry := GREATEST(1, CEIL(EXTRACT(EPOCH FROM (v_minute_oldest + interval '1 minute' - now())))::integer);
    RETURN jsonb_build_object('allowed', false, 'reason', 'minute_limit', 'retryAfterSeconds', v_retry, 'limit', 10);
  END IF;

  SELECT count(*)::integer, min(created_at) INTO v_day_count, v_day_oldest
    FROM public.wallet_activity_query_events
    WHERE user_id = p_user_id AND query_type = 'history' AND created_at > now() - interval '24 hours';
  IF v_day_count >= 200 THEN
    v_retry := GREATEST(1, CEIL(EXTRACT(EPOCH FROM (v_day_oldest + interval '24 hours' - now())))::integer);
    RETURN jsonb_build_object('allowed', false, 'reason', 'daily_limit', 'retryAfterSeconds', v_retry, 'limit', 200);
  END IF;

  INSERT INTO public.wallet_activity_query_events (user_id, query_type) VALUES (p_user_id, 'history');
  RETURN jsonb_build_object('allowed', true, 'minuteRemaining', 9 - v_minute_count, 'dailyRemaining', 199 - v_day_count);
END;
$$;
REVOKE ALL ON FUNCTION public.consume_wallet_activity_query_limit_personal(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_wallet_activity_query_limit_personal(uuid) TO service_role;
