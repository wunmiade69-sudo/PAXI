-- Self-custody BSC transaction submission audit + per-account rate limits.
-- Private keys and recovery phrases are never stored in these tables.

CREATE TABLE IF NOT EXISTS public.wallet_transaction_rate_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  wallet_address text NOT NULL CHECK (wallet_address ~ '^0x[a-f0-9]{40}$'),
  transaction_hash text NOT NULL UNIQUE CHECK (transaction_hash ~ '^0x[a-f0-9]{64}$'),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS wallet_tx_rate_user_created_idx
  ON public.wallet_transaction_rate_events (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS wallet_tx_rate_user_wallet_created_idx
  ON public.wallet_transaction_rate_events (user_id, wallet_address, created_at DESC);

CREATE TABLE IF NOT EXISTS public.wallet_onchain_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  wallet_address text NOT NULL CHECK (wallet_address ~ '^0x[a-f0-9]{40}$'),
  transaction_hash text NOT NULL UNIQUE CHECK (transaction_hash ~ '^0x[a-f0-9]{64}$'),
  recipient_address text NOT NULL CHECK (recipient_address ~ '^0x[a-f0-9]{40}$'),
  asset_type text NOT NULL CHECK (asset_type IN ('native', 'token')),
  asset_contract text CHECK (asset_contract IS NULL OR asset_contract ~ '^0x[a-f0-9]{40}$'),
  amount_base_units text NOT NULL CHECK (amount_base_units ~ '^[0-9]+$'),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS wallet_onchain_tx_user_created_idx
  ON public.wallet_onchain_transactions (user_id, created_at DESC);

ALTER TABLE public.wallet_transaction_rate_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wallet_onchain_transactions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.wallet_transaction_rate_events FROM anon, authenticated;
REVOKE ALL ON public.wallet_onchain_transactions FROM anon, authenticated;
GRANT ALL ON public.wallet_transaction_rate_events TO service_role;
GRANT ALL ON public.wallet_onchain_transactions TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.wallet_transaction_rate_events_id_seq TO service_role;

CREATE OR REPLACE FUNCTION public.consume_wallet_transaction_rate_limit(
  p_user_id uuid,
  p_wallet_address text,
  p_transaction_hash text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_recent_count integer;
  v_recent_oldest timestamptz;
  v_day_count integer;
  v_day_oldest timestamptz;
  v_wallet_day_count integer;
  v_wallet_day_oldest timestamptz;
  v_retry_after integer;
BEGIN
  IF p_user_id IS NULL
     OR p_wallet_address !~ '^0x[a-f0-9]{40}$'
     OR p_transaction_hash !~ '^0x[a-f0-9]{64}$' THEN
    RETURN jsonb_build_object('allowed', false, 'reason', 'invalid_request', 'retryAfterSeconds', 0);
  END IF;

  -- Serialize submissions per PAXI account so concurrent calls cannot race the limits.
  PERFORM pg_advisory_xact_lock(hashtextextended('paxi-wallet-tx:' || p_user_id::text, 0));

  IF EXISTS (
    SELECT 1 FROM public.wallet_transaction_rate_events
    WHERE transaction_hash = p_transaction_hash AND user_id = p_user_id
  ) THEN
    RETURN jsonb_build_object('allowed', true, 'duplicate', true, 'retryAfterSeconds', 0);
  END IF;

  -- Keep the rate-event table small; history has its own retention policy.
  DELETE FROM public.wallet_transaction_rate_events
  WHERE user_id = p_user_id AND created_at < now() - interval '48 hours';
  DELETE FROM public.wallet_onchain_transactions
  WHERE user_id = p_user_id AND created_at < now() - interval '180 days';

  SELECT count(*)::integer, min(created_at)
    INTO v_recent_count, v_recent_oldest
  FROM public.wallet_transaction_rate_events
  WHERE user_id = p_user_id AND created_at > now() - interval '10 minutes';

  IF v_recent_count >= 5 THEN
    v_retry_after := GREATEST(1, CEIL(EXTRACT(EPOCH FROM (v_recent_oldest + interval '10 minutes' - now())))::integer);
    RETURN jsonb_build_object('allowed', false, 'reason', 'account_short_window_limit', 'retryAfterSeconds', v_retry_after, 'limit', 5, 'windowSeconds', 600);
  END IF;

  SELECT count(*)::integer, min(created_at)
    INTO v_day_count, v_day_oldest
  FROM public.wallet_transaction_rate_events
  WHERE user_id = p_user_id AND created_at > now() - interval '24 hours';

  IF v_day_count >= 30 THEN
    v_retry_after := GREATEST(1, CEIL(EXTRACT(EPOCH FROM (v_day_oldest + interval '24 hours' - now())))::integer);
    RETURN jsonb_build_object('allowed', false, 'reason', 'account_daily_limit', 'retryAfterSeconds', v_retry_after, 'limit', 30, 'windowSeconds', 86400);
  END IF;

  SELECT count(*)::integer, min(created_at)
    INTO v_wallet_day_count, v_wallet_day_oldest
  FROM public.wallet_transaction_rate_events
  WHERE user_id = p_user_id
    AND wallet_address = p_wallet_address
    AND created_at > now() - interval '24 hours';

  IF v_wallet_day_count >= 20 THEN
    v_retry_after := GREATEST(1, CEIL(EXTRACT(EPOCH FROM (v_wallet_day_oldest + interval '24 hours' - now())))::integer);
    RETURN jsonb_build_object('allowed', false, 'reason', 'wallet_daily_limit', 'retryAfterSeconds', v_retry_after, 'limit', 20, 'windowSeconds', 86400);
  END IF;

  INSERT INTO public.wallet_transaction_rate_events (user_id, wallet_address, transaction_hash)
  VALUES (p_user_id, p_wallet_address, p_transaction_hash);

  RETURN jsonb_build_object(
    'allowed', true,
    'duplicate', false,
    'accountShortWindowRemaining', 4 - v_recent_count,
    'accountDailyRemaining', 29 - v_day_count,
    'walletDailyRemaining', 19 - v_wallet_day_count
  );
END;
$$;

REVOKE ALL ON FUNCTION public.consume_wallet_transaction_rate_limit(uuid, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_wallet_transaction_rate_limit(uuid, text, text) TO service_role;
