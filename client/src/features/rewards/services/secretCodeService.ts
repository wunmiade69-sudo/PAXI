import { supabase } from '@lib/supabase/supabaseClient';
interface FunctionErrorPayload {
  error?: unknown;
}

async function extractFunctionErrorMessage(error: unknown): Promise<string | null> {
  if (!error || typeof error !== 'object' || !('context' in error)) return null;

  const context = (error as { context?: unknown }).context;
  if (!(context instanceof Response)) return null;

  try {
    const payload = (await context.clone().json()) as FunctionErrorPayload;
    return typeof payload.error === 'string' && payload.error.trim().length > 0
      ? payload.error
      : null;
  } catch {
    return null;
  }
}

export async function redeemSecretCode(code: string): Promise<{ label: string; amount: number; currency: string }> {
  const idempotencyKey =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : `sc-${Date.now()}-${Math.random()}`;

  const { data, error } = await supabase.functions.invoke('redeem-secret-code', {
    body: { code, idempotencyKey },
  });

  if (error) {
    const serverMessage = await extractFunctionErrorMessage(error);
    throw new Error(serverMessage ?? error.message ?? 'Failed to redeem code');
  }
  if (data?.error) throw new Error(data.error);

  const claim = data.claim;
  return {
    label: claim?.reward_config?.label ?? claim?.reward_config?.item_code ?? 'Reward',
    amount: claim?.reward_config?.amount ? parseFloat(claim.reward_config.amount) : 0,
    currency: claim?.reward_config?.currency_type ?? '',
  };
}
