import { supabase } from "@lib/supabase/supabaseClient";

interface FunctionErrorPayload {
  error?: unknown;
  code?: unknown;
}

async function extractFunctionErrorMessage(
  error: unknown
): Promise<string | null> {
  if (!error || typeof error !== "object" || !("context" in error)) return null;

  const context = (error as { context?: unknown }).context;
  if (!(context instanceof Response)) return null;

  try {
    const payload = (await context.clone().json()) as FunctionErrorPayload;
    return typeof payload.error === "string" && payload.error.trim().length > 0
      ? payload.error
      : null;
  } catch {
    return null;
  }
}

export interface WithdrawalConfig {
  currency: string;
  minAmount: number;
  maxAmount: number | null;
  requestLimit: number | null;
  feePercentage: number;
  feeFlat: number;
  cooldownMinutes: number;
  requiresAdminApproval: boolean;
}

export interface WithdrawalRequestRecord {
  id: string;
  currency: string;
  amount: number;
  feeAmount: number;
  netAmount: number;
  destinationAddress: string;
  network: string;
  status:
    | "pending"
    | "approved"
    | "processing"
    | "completed"
    | "rejected"
    | "cancelled";
  txHash: string | null;
  requestedAt: string;
  completedAt: string | null;
  rejectionReason: string | null;
}

interface WithdrawalConfigRow {
  currency: string;
  min_amount: string;
  max_amount: string | null;
  request_limit: number | null;
  fee_percentage: string;
  fee_flat: string;
  cooldown_minutes: number;
  requires_admin_approval: boolean;
}

interface WithdrawalRequestRow {
  id: string;
  currency: string;
  amount: string;
  fee_amount: string;
  net_amount: string;
  destination_address: string;
  network: string;
  status: WithdrawalRequestRecord["status"];
  tx_hash: string | null;
  requested_at: string;
  completed_at: string | null;
  rejection_reason: string | null;
}

export async function getWithdrawalConfig(
  currency: "points" | "tokens" | "usdt"
): Promise<WithdrawalConfig | null> {
  const { data, error } = await supabase
    .from("withdrawal_config")
    .select(
      "currency, min_amount::text, max_amount::text, request_limit, fee_percentage::text, fee_flat::text, cooldown_minutes, requires_admin_approval"
    )
    .eq("currency", currency)
    .eq("is_active", true)
    .maybeSingle();

  if (error) throw new Error(error.message);
  if (!data) return null;

  const row = data as WithdrawalConfigRow;
  return {
    currency: row.currency,
    minAmount: parseFloat(row.min_amount),
    maxAmount: row.max_amount !== null ? parseFloat(row.max_amount) : null,
    requestLimit: row.request_limit,
    feePercentage: parseFloat(row.fee_percentage),
    feeFlat: parseFloat(row.fee_flat),
    cooldownMinutes: row.cooldown_minutes,
    requiresAdminApproval: row.requires_admin_approval,
  };
}

export async function getMyWithdrawalRequests(
  limit = 20
): Promise<WithdrawalRequestRecord[]> {
  const { data, error } = await supabase
    .from("withdrawal_requests")
    .select(
      "id, currency, amount::text, fee_amount::text, net_amount::text, destination_address, network, status, tx_hash, requested_at, completed_at, rejection_reason"
    )
    .order("requested_at", { ascending: false })
    .limit(limit);

  if (error) throw new Error(error.message);

  return ((data ?? []) as WithdrawalRequestRow[]).map(row => ({
    id: row.id,
    currency: row.currency,
    amount: parseFloat(row.amount),
    feeAmount: parseFloat(row.fee_amount),
    netAmount: parseFloat(row.net_amount),
    destinationAddress: row.destination_address,
    network: row.network,
    status: row.status,
    txHash: row.tx_hash,
    requestedAt: row.requested_at,
    completedAt: row.completed_at,
    rejectionReason: row.rejection_reason,
  }));
}

export async function requestWithdrawal(params: {
  currency: string;
  amount: number;
  destinationAddress: string;
  network?: string;
}): Promise<void> {
  const idempotencyKey =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `wd-${Date.now()}-${Math.random()}`;

  const { data, error } = await supabase.functions.invoke("withdraw-request", {
    body: {
      currency: params.currency,
      amount: params.amount,
      destinationAddress: params.destinationAddress,
      network: params.network ?? "BEP20",
      idempotencyKey,
    },
  });

  if (error) {
    const serverMessage = await extractFunctionErrorMessage(error);
    throw new Error(
      serverMessage ?? error.message ?? "Failed to submit withdrawal request"
    );
  }
  if (data?.error) throw new Error(data.error);
  const request = Array.isArray(data?.request) ? data.request[0] : data?.request;
  if (typeof request?.id !== "string" || !request.id) {
    throw new Error("Withdrawal could not be confirmed. Check your request history before submitting again.");
  }
}
