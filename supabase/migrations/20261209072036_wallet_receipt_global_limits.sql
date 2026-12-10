CREATE INDEX IF NOT EXISTS wallet_activity_query_type_created_idx
  ON public.wallet_activity_query_events (query_type, created_at DESC);

CREATE OR REPLACE FUNCTION public.consume_wallet_receipt_query_limit(p_user_id uuid)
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
  v_global_minute_count integer;
  v_global_minute_oldest timestamptz;
  v_retry integer;
BEGIN
  IF p_user_id IS NULL THEN
    RETURN jsonb_build_object('allowed', false, 'reason', 'invalid_user');
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('paxi-wallet-receipt:' || p_user_id::text, 0));
  PERFORM pg_advisory_xact_lock(hashtextextended('paxi-wallet-activity-global', 0));
  -- Retain a full week of history-indexer events for its shared weekly allowance.
  DELETE FROM public.wallet_activity_query_events WHERE created_at < now() - interval '8 days';

  SELECT count(*)::integer, min(created_at) INTO v_global_minute_count, v_global_minute_oldest
    FROM public.wallet_activity_query_events
    WHERE query_type = 'receipt' AND created_at > now() - interval '1 minute';
  IF v_global_minute_count >= 200 THEN
    v_retry := GREATEST(1, CEIL(EXTRACT(EPOCH FROM (v_global_minute_oldest + interval '1 minute' - now())))::integer);
    RETURN jsonb_build_object('allowed', false, 'reason', 'global_receipt_minute_limit', 'retryAfterSeconds', v_retry, 'limit', 200);
  END IF;

  SELECT count(*)::integer, min(created_at) INTO v_minute_count, v_minute_oldest
    FROM public.wallet_activity_query_events
    WHERE user_id = p_user_id AND query_type = 'receipt' AND created_at > now() - interval '1 minute';
  IF v_minute_count >= 15 THEN
    v_retry := GREATEST(1, CEIL(EXTRACT(EPOCH FROM (v_minute_oldest + interval '1 minute' - now())))::integer);
    RETURN jsonb_build_object('allowed', false, 'reason', 'receipt_minute_limit', 'retryAfterSeconds', v_retry, 'limit', 15);
  END IF;

  SELECT count(*)::integer, min(created_at) INTO v_day_count, v_day_oldest
    FROM public.wallet_activity_query_events
    WHERE user_id = p_user_id AND query_type = 'receipt' AND created_at > now() - interval '24 hours';
  IF v_day_count >= 300 THEN
    v_retry := GREATEST(1, CEIL(EXTRACT(EPOCH FROM (v_day_oldest + interval '24 hours' - now())))::integer);
    RETURN jsonb_build_object('allowed', false, 'reason', 'receipt_daily_limit', 'retryAfterSeconds', v_retry, 'limit', 300);
  END IF;

  INSERT INTO public.wallet_activity_query_events (user_id, query_type) VALUES (p_user_id, 'receipt');
  RETURN jsonb_build_object('allowed', true, 'minuteRemaining', 14 - v_minute_count, 'dailyRemaining', 299 - v_day_count,
    'globalMinuteRemaining', 199 - v_global_minute_count);
END;
$$;
REVOKE ALL ON FUNCTION public.consume_wallet_receipt_query_limit(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_wallet_receipt_query_limit(uuid) TO service_role;
