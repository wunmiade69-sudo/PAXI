ALTER TABLE public.wallet_onchain_transactions
  ADD COLUMN IF NOT EXISTS receipt_status text NOT NULL DEFAULT 'submitted'
    CHECK (receipt_status IN ('submitted','pending','confirmed','failed','not_found')),
  ADD COLUMN IF NOT EXISTS block_number bigint,
  ADD COLUMN IF NOT EXISTS gas_used text,
  ADD COLUMN IF NOT EXISTS effective_gas_price_wei text,
  ADD COLUMN IF NOT EXISTS actual_fee_wei text,
  ADD COLUMN IF NOT EXISTS confirmed_at timestamptz,
  ADD COLUMN IF NOT EXISTS last_receipt_checked_at timestamptz;

CREATE INDEX IF NOT EXISTS wallet_onchain_tx_receipt_status_idx
  ON public.wallet_onchain_transactions (user_id, receipt_status, created_at DESC);
