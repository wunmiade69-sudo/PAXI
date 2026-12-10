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
  v_global_last timestamptz;
  v_global_minute_count integer;
  v_global_minute_oldest timestamptz;
  v_global_hour_count integer;
  v_global_hour_oldest timestamptz;
  v_global_day_count integer;
  v_global_day_oldest timestamptz;
  v_global_week_count integer;
  v_global_week_oldest timestamptz;
  v_retry integer;
BEGIN
  IF p_user_id IS NULL THEN
    RETURN jsonb_build_object('allowed', false, 'reason', 'invalid_user');
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('paxi-wallet-activity:' || p_user_id::text, 0));
  PERFORM pg_advisory_xact_lock(hashtextextended('paxi-wallet-activity-global', 0));
  DELETE FROM public.wallet_activity_query_events WHERE created_at < now() - interval '8 days';

  SELECT max(created_at) INTO v_global_last
    FROM public.wallet_activity_query_events
    WHERE query_type = 'history' AND created_at > now() - interval '1 second';
  IF v_global_last IS NOT NULL THEN
    v_retry := GREATEST(1, CEIL(EXTRACT(EPOCH FROM (v_global_last + interval '1 second' - now())))::integer);
    RETURN jsonb_build_object('allowed', false, 'reason', 'global_explorer_rate_limit', 'retryAfterSeconds', v_retry);
  END IF;

  -- Each refresh makes two Binplorer calls. Nine refreshes/minute = 18 calls,
  -- and 45 refreshes/hour = 90 calls; this stays under the newer 20/minute,
  -- 100/hour shared freekey listing with operating headroom.
  SELECT count(*)::integer, min(created_at) INTO v_global_minute_count, v_global_minute_oldest
    FROM public.wallet_activity_query_events
    WHERE query_type = 'history' AND created_at > now() - interval '1 minute';
  IF v_global_minute_count >= 9 THEN
    v_retry := GREATEST(1, CEIL(EXTRACT(EPOCH FROM (v_global_minute_oldest + interval '1 minute' - now())))::integer);
    RETURN jsonb_build_object('allowed', false, 'reason', 'global_explorer_minute_limit', 'retryAfterSeconds', v_retry, 'limit', 9);
  END IF;

  SELECT count(*)::integer, min(created_at) INTO v_global_hour_count, v_global_hour_oldest
    FROM public.wallet_activity_query_events
    WHERE query_type = 'history' AND created_at > now() - interval '1 hour';
  IF v_global_hour_count >= 45 THEN
    v_retry := GREATEST(1, CEIL(EXTRACT(EPOCH FROM (v_global_hour_oldest + interval '1 hour' - now())))::integer);
    RETURN jsonb_build_object('allowed', false, 'reason', 'global_explorer_hour_limit', 'retryAfterSeconds', v_retry, 'limit', 45);
  END IF;

  SELECT count(*)::integer, min(created_at) INTO v_global_day_count, v_global_day_oldest
    FROM public.wallet_activity_query_events
    WHERE query_type = 'history' AND created_at > now() - interval '24 hours';
  IF v_global_day_count >= 350 THEN
    v_retry := GREATEST(1, CEIL(EXTRACT(EPOCH FROM (v_global_day_oldest + interval '24 hours' - now())))::integer);
    RETURN jsonb_build_object('allowed', false, 'reason', 'global_explorer_day_limit', 'retryAfterSeconds', v_retry, 'limit', 350);
  END IF;

  SELECT count(*)::integer, min(created_at) INTO v_global_week_count, v_global_week_oldest
    FROM public.wallet_activity_query_events
    WHERE query_type = 'history' AND created_at > now() - interval '7 days';
  IF v_global_week_count >= 1200 THEN
    v_retry := GREATEST(1, CEIL(EXTRACT(EPOCH FROM (v_global_week_oldest + interval '7 days' - now())))::integer);
    RETURN jsonb_build_object('allowed', false, 'reason', 'global_explorer_week_limit', 'retryAfterSeconds', v_retry, 'limit', 1200);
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
  RETURN jsonb_build_object('allowed', true, 'minuteRemaining', 9 - v_minute_count, 'dailyRemaining', 199 - v_day_count,
    'globalMinuteRemaining', 8 - v_global_minute_count,
    'globalHourRemaining', 44 - v_global_hour_count, 'globalDayRemaining', 349 - v_global_day_count,
    'globalWeekRemaining', 1199 - v_global_week_count);
END;
$$;
REVOKE ALL ON FUNCTION public.consume_wallet_activity_query_limit(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_wallet_activity_query_limit(uuid) TO service_role;
