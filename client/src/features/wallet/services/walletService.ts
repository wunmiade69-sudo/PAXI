import { supabase } from '@lib/supabase/supabaseClient';
import type { Wallet } from '../types/wallet.types';

interface WalletRow {
  id: string;
  user_id: string;
  balance_points: string;
  balance_tokens: string;
  balance_usdt: string;
  updated_at: string;
}

function mapWalletRow(row: WalletRow): Wallet {
  return {
    id: row.id,
    userId: row.user_id,
    balancePoints: row.balance_points,
    balanceTokens: row.balance_tokens,
    balanceUsdt: row.balance_usdt,
    updatedAt: row.updated_at,
  };
}

/**
 * Loads the signed-in user's wallet. Balances are cast to text in the
 * query (`::text`) so large/precise NUMERIC values are never round-
 * tripped through a JS `number` and silently lose precision - callers
 * that need to do math on them should use a decimal library rather
 * than parseFloat.
 */
export async function getMyWallet(): Promise<Wallet> {
  const { data, error } = await supabase
    .from('wallets')
    .select(
      'id, user_id, balance_points::text, balance_tokens::text, balance_usdt::text, updated_at',
    )
    .single();

  if (error || !data) {
    throw new Error(error?.message ?? 'Failed to load wallet');
  }

  return mapWalletRow(data as WalletRow);
}
