import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { corsHeaders } from '../_shared/cors.ts';
import { BSC_MAINNET_CHAIN_ID, readBscDepositConfiguration, type BscDepositConfiguration } from '../_shared/bscDepositConfig.ts';

const TRANSFER_TOPIC = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
const USDT_DECIMALS = 18;
const TX_HASH_PATTERN = /^0x[a-fA-F0-9]{64}$/;
const ADDRESS_PATTERN = /^0x[a-fA-F0-9]{40}$/;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

type JsonRecord = Record<string, unknown>;
type RpcLog = { address?: string; topics?: string[]; data?: string; logIndex?: string };
type Transaction = { from?: string; blockNumber?: string | null };
type Receipt = { status?: string; blockNumber?: string | null; logs?: RpcLog[] | null };
type Block = { timestamp?: string | null };
type VerifiedTransfer = { fromAddress: string; amount: string; logIndex: number };

function createSupabaseAdminClient() {
  const url = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !serviceRoleKey) throw new Error('Missing Supabase environment variables for admin client');
  return createClient(url, serviceRoleKey, { auth: { persistSession: false } });
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
}

function normalizeAddress(value: string | null | undefined): string | null {
  const trimmed = value?.trim() ?? '';
  return ADDRESS_PATTERN.test(trimmed) ? trimmed.toLowerCase() : null;
}

function normalizeTxHash(value: unknown): string | null {
  const trimmed = typeof value === 'string' ? value.trim() : '';
  return TX_HASH_PATTERN.test(trimmed) ? trimmed.toLowerCase() : null;
}

function parseHex(value: string | null | undefined): bigint | null {
  if (!value || !/^0x[0-9a-f]+$/i.test(value)) return null;
  try { return BigInt(value); } catch { return null; }
}

function formatUnits(value: bigint, decimals: number): string {
  const base = 10n ** BigInt(decimals);
  const whole = value / base;
  const remainder = value % base;
  if (remainder === 0n) return whole.toString();
  return `${whole.toString()}.${remainder.toString().padStart(decimals, '0').replace(/0+$/, '')}`;
}

function parseUsdtAtomic(value: unknown): bigint | null {
  const text = typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '';
  if (!/^\d+(?:\.\d+)?$/.test(text)) return null;
  const [whole, fraction = ''] = text.split('.');
  if (fraction.length > USDT_DECIMALS) return null;
  try {
    return BigInt(whole) * (10n ** BigInt(USDT_DECIMALS))
      + BigInt((fraction + '0'.repeat(USDT_DECIMALS)).slice(0, USDT_DECIMALS));
  } catch {
    return null;
  }
}

function normalizeClaimId(value: unknown): string | null {
  const claimId = typeof value === 'string' ? value.trim() : '';
  return UUID_PATTERN.test(claimId) ? claimId.toLowerCase() : null;
}

function topicAddress(topic: string | undefined): string | null {
  return topic && /^0x[0-9a-f]{64}$/i.test(topic) ? normalizeAddress(`0x${topic.slice(-40)}`) : null;
}

async function fetchJson(url: string, init?: RequestInit): Promise<JsonRecord> {
  const response = await fetch(url, init);
  const text = await response.text();
  let body: unknown;
  try { body = text ? JSON.parse(text) : null; } catch { throw new Error(`Blockchain provider returned invalid JSON (${response.status})`); }
  if (!response.ok || !body || typeof body !== 'object') throw new Error(`Blockchain provider request failed (${response.status})`);
  return body as JsonRecord;
}

async function callBscScanProxy(configuration: BscDepositConfiguration, method: string, params: unknown[]): Promise<unknown> {
  const url = new URL('https://api.bscscan.com/api');
  url.searchParams.set('module', 'proxy');
  url.searchParams.set('action', method);
  url.searchParams.set('apikey', configuration.bscScanApiKey);
  if (params[0]) url.searchParams.set('txhash', String(params[0]));
  const response = await fetchJson(url.toString());
  if (response.error) throw new Error(`BscScan ${method} failed`);
  return response.result;
}

async function callBscRpc(configuration: BscDepositConfiguration, method: string, params: unknown[]): Promise<unknown> {
  const response = await fetchJson(configuration.rpcUrl, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: crypto.randomUUID(), method, params }),
  });
  if (response.error) throw new Error(`BSC RPC ${method} failed`);
  return response.result;
}

async function callBlockchainMethod(configuration: BscDepositConfiguration, method: string, params: unknown[]): Promise<unknown> {
  try {
    return await callBscRpc(configuration, method, params);
  } catch (rpcError) {
    if (!['eth_getTransactionByHash', 'eth_getTransactionReceipt'].includes(method)) throw rpcError;
    console.error(`BSC RPC ${method} failed; attempting configured BscScan fallback`, rpcError);
    return callBscScanProxy(configuration, method, params);
  }
}

function parseBscBlockTimestamp(block: Block | null): Date {
  const seconds = parseHex(block?.timestamp);
  if (seconds === null || seconds < 0n) throw new Error('BSC transaction block timestamp was unavailable');
  const milliseconds = seconds * 1000n;
  if (milliseconds > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error('BSC transaction block timestamp was invalid');
  const timestamp = new Date(Number(milliseconds));
  if (Number.isNaN(timestamp.getTime())) throw new Error('BSC transaction block timestamp was invalid');
  return timestamp;
}

function resolveTransfer(receipt: Receipt, depositAddress: string, usdtContract: string): VerifiedTransfer | null {
  const matches: VerifiedTransfer[] = [];
  for (const log of Array.isArray(receipt.logs) ? receipt.logs : []) {
    if (normalizeAddress(log.address) !== usdtContract || (log.topics?.[0] ?? '').toLowerCase() !== TRANSFER_TOPIC) continue;
    const recipient = topicAddress(log.topics?.[2]);
    const fromAddress = topicAddress(log.topics?.[1]);
    const rawAmount = parseHex(log.data);
    const logIndex = parseHex(log.logIndex);
    if (!recipient || !fromAddress || !rawAmount || rawAmount <= 0n || logIndex === null || logIndex > BigInt(Number.MAX_SAFE_INTEGER)) continue;
    if (recipient === depositAddress) matches.push({ fromAddress, amount: formatUnits(rawAmount, USDT_DECIMALS), logIndex: Number(logIndex) });
  }
  return matches.length === 1 ? matches[0] : null;
}

async function sendTelegramDepositNotification(
  supabaseAdmin: ReturnType<typeof createSupabaseAdminClient>, userId: string, amount: string, txHash: string,
  confirmations: number, confirmationsRequired: number, reviewReady: boolean,
) {
  try {
    const { data: userRecord } = await supabaseAdmin.from('users').select('telegram_id').eq('id', userId).maybeSingle();
    const telegramId = userRecord?.telegram_id;
    const botToken = Deno.env.get('TELEGRAM_BOT_TOKEN')?.trim();
    if (!telegramId || !botToken) return;
    const body = reviewReady
      ? 'Deposit detected. Your BSC transaction has been submitted for verification. Your balance will update after approval.'
      : `Deposit detected. It is waiting for BSC confirmations (${confirmations}/${confirmationsRequired}) before administrator review.`;
    await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: telegramId, text: `<b>USDT Deposit Pending</b>\n\n${body}\n\n<b>Amount:</b> ${amount} USDT\n<b>Hash:</b> <code>${txHash.slice(0, 10)}...${txHash.slice(-8)}</code>`, parse_mode: 'HTML' }),
    });
  } catch (error) { console.error('Failed to dispatch Telegram deposit notification:', error); }
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });
  if (req.method !== 'POST') return jsonResponse({ error: 'Method not allowed', code: 'method_not_allowed' }, 405);
  const accessToken = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '').trim();
  if (!accessToken) return jsonResponse({ error: 'Unauthorized', code: 'unauthorized' }, 401);

  const supabaseAdmin = createSupabaseAdminClient();
  const { data: authData, error: authError } = await supabaseAdmin.auth.getUser(accessToken);
  if (authError || !authData.user) return jsonResponse({ error: 'Unauthorized', code: 'unauthorized' }, 401);
  const { data: player, error: playerError } = await supabaseAdmin.from('users').select('id').eq('auth_user_id', authData.user.id).maybeSingle();
  if (playerError || !player) return jsonResponse({ error: 'PAXI account not found', code: 'account_not_found' }, 403);

  let body: { txHash?: unknown; claimId?: unknown };
  try { body = (await req.json()) as { txHash?: unknown; claimId?: unknown }; } catch { return jsonResponse({ error: 'Invalid request body', code: 'invalid_body' }, 400); }
  const txHash = normalizeTxHash(body.txHash);
  if (!txHash) return jsonResponse({ error: 'That transaction hash is invalid. Paste the complete BSC transaction hash and try again.', code: 'invalid_hash' }, 400);

  const configuration = readBscDepositConfiguration();
  if (!configuration) {
    console.error('BSC deposit configuration is incomplete');
    return jsonResponse({ error: 'BSC deposit verification is temporarily unavailable', code: 'server_misconfigured' }, 503);
  }

  try {
    const { data: existing, error: existingError } = await supabaseAdmin
      .from('deposits').select('id, user_id, amount, confirmations, review_status').eq('tx_hash', txHash).maybeSingle();
    if (existingError) throw existingError;
    if (existing?.user_id && existing.user_id !== player.id) return jsonResponse({ error: 'This BSC transaction has already been submitted', code: 'duplicate_tx' }, 409);
    if (existing?.review_status === 'approved') return jsonResponse({ success: true, status: 'approved', depositId: existing.id, amount: existing.amount, confirmations: existing.confirmations, message: 'This BSC deposit has already been approved.' });
    if (existing?.review_status === 'rejected') return jsonResponse({ error: 'This BSC deposit was rejected and cannot be submitted again', code: 'rejected_tx' }, 409);

    const claimId = normalizeClaimId(body.claimId);
    if (!claimId) return jsonResponse({ error: 'Create an exact USDT deposit claim before submitting a new BSC transaction hash.', code: 'claim_required' }, 400);
    const { data: claim, error: claimError } = await supabaseAdmin
      .from('bsc_deposit_claims')
      .select('id, expected_amount, status, issued_at, expires_at, matched_tx_hash')
      .eq('id', claimId)
      .eq('user_id', player.id)
      .maybeSingle();
    if (claimError) throw claimError;
    if (!claim) return jsonResponse({ error: 'Your BSC deposit claim was not found. Create a new exact amount before depositing.', code: 'claim_not_found' }, 404);
    if (claim.status === 'open' && new Date(claim.expires_at).getTime() <= Date.now()) {
      return jsonResponse({ error: 'Your exact BSC deposit amount has expired. Create a new claim before depositing.', code: 'claim_expired' }, 409);
    }
    if (claim.status === 'expired' || claim.status === 'cancelled') {
      return jsonResponse({ error: 'Your BSC deposit claim is no longer active. Create a new exact amount before depositing.', code: 'claim_expired' }, 409);
    }
    if (claim.status === 'matched' && claim.matched_tx_hash !== txHash) {
      return jsonResponse({ error: 'This BSC deposit claim is already connected to another transaction.', code: 'claim_already_matched' }, 409);
    }

    const [transactionResult, receiptResult, chainIdResult] = await Promise.all([
      callBlockchainMethod(configuration, 'eth_getTransactionByHash', [txHash]),
      callBlockchainMethod(configuration, 'eth_getTransactionReceipt', [txHash]),
      callBlockchainMethod(configuration, 'eth_chainId', []),
    ]);
    const transaction = transactionResult as Transaction | null;
    const receipt = receiptResult as Receipt | null;
    if (parseHex(chainIdResult as string) !== BigInt(BSC_MAINNET_CHAIN_ID)) {
      console.error('Configured provider did not report BSC chain id 56');
      return jsonResponse({ error: 'BSC deposit verification is temporarily unavailable', code: 'wrong_provider_network' }, 503);
    }
    if (!transaction) return jsonResponse({ error: 'That BSC transaction hash was not found. Check the hash or wait for the transaction to appear on BSC.', code: 'tx_not_found' }, 404);
    if (!receipt) return jsonResponse({ success: true, status: 'awaiting_confirmations', confirmations: 0, requiredConfirmations: configuration.confirmationsRequired, message: 'Transaction detected on BSC. It has not been mined yet, so no balance change has been made.' }, 202);
    if ((receipt.status ?? '').toLowerCase() !== '0x1') return jsonResponse({ error: 'This BSC transaction failed and cannot be used for a deposit', code: 'tx_failed' }, 400);

    const transfer = resolveTransfer(receipt, configuration.depositAddress, configuration.usdtContract);
    if (!transfer) return jsonResponse({ error: 'No single valid BSC USDT transfer to the configured PAXI deposit address was found in this transaction', code: 'transfer_not_found' }, 400);
    if (parseUsdtAtomic(transfer.amount) !== parseUsdtAtomic(claim.expected_amount)) {
      return jsonResponse({ error: 'The USDT amount in this BSC transaction does not match your server-issued exact deposit amount.', code: 'claim_amount_mismatch' }, 409);
    }

    const txBlock = parseHex(receipt.blockNumber ?? transaction.blockNumber);
    if (txBlock === null) throw new Error('Mined BSC receipt did not contain a block number');
    const receiptBlockTag = receipt.blockNumber ?? transaction.blockNumber;
    if (!receiptBlockTag) throw new Error('Mined BSC receipt did not contain a block tag');
    const [latestBlockResult, blockResult] = await Promise.all([
      callBlockchainMethod(configuration, 'eth_blockNumber', []),
      callBlockchainMethod(configuration, 'eth_getBlockByNumber', [receiptBlockTag, false]),
    ]);
    const latestBlock = parseHex(latestBlockResult as string);
    const confirmations = txBlock !== null && latestBlock !== null && latestBlock >= txBlock ? Number(latestBlock - txBlock + 1n) : 0;
    const verifiedBlockTimestamp = parseBscBlockTimestamp(blockResult as Block | null);
    const claimIssuedAt = new Date(claim.issued_at);
    if (Number.isNaN(claimIssuedAt.getTime())) {
      console.error('BSC deposit claim has an invalid issued_at timestamp:', claim.id);
      return jsonResponse({ error: 'BSC deposit verification is temporarily unavailable.', code: 'claim_unavailable' }, 503);
    }
    if (verifiedBlockTimestamp.getTime() < claimIssuedAt.getTime()) {
      return jsonResponse({
        error: 'This BSC transfer was mined before the exact deposit claim was issued. Create a new claim, then make a new transfer for its exact amount.',
        code: 'transaction_predates_claim',
      }, 400);
    }

    const { data: deposit, error: recordError } = await supabaseAdmin.rpc('record_verified_bsc_deposit_claim', {
      p_user_id: player.id, p_claim_id: claimId, p_tx_hash: txHash, p_amount: transfer.amount, p_from_address: transfer.fromAddress,
      p_to_address: configuration.depositAddress, p_confirmations: confirmations, p_chain_id: BSC_MAINNET_CHAIN_ID,
      p_token_contract: configuration.usdtContract, p_transfer_log_index: transfer.logIndex,
      p_block_number: txBlock === null ? null : Number(txBlock), p_receipt_status: receipt.status?.toLowerCase() ?? '0x0',
      p_expected_usdt_contract: configuration.usdtContract, p_expected_deposit_address: configuration.depositAddress,
      p_confirmations_required: configuration.confirmationsRequired,
      p_block_timestamp: verifiedBlockTimestamp.toISOString(),
      p_verification_metadata: {
        provider_chain_id: BSC_MAINNET_CHAIN_ID,
        verified_at: new Date().toISOString(),
        transaction_from: normalizeAddress(transaction.from),
        deposit_claim_id: claimId,
        expected_amount: claim.expected_amount,
        verified_block_timestamp: verifiedBlockTimestamp.toISOString(),
      },
    });
    if (recordError) {
      const message = recordError.message?.toLowerCase() ?? '';
      if (message.includes('exact amount')) return jsonResponse({ error: 'The BSC USDT amount does not match your server-issued exact deposit amount.', code: 'claim_amount_mismatch' }, 409);
      if (message.includes('claim has expired') || message.includes('claim is no longer active')) return jsonResponse({ error: 'Your BSC deposit claim has expired. Create a new exact amount before depositing.', code: 'claim_expired' }, 409);
      if (message.includes('already bound')) return jsonResponse({ error: 'This BSC deposit claim is already connected to another transaction.', code: 'claim_already_matched' }, 409);
      if (message.includes('predates this exact deposit claim')) return jsonResponse({ error: 'This BSC transfer was mined before the exact deposit claim was issued. Create a new claim, then make a new transfer for its exact amount.', code: 'transaction_predates_claim' }, 409);
      throw recordError;
    }

    const reviewReady = confirmations >= configuration.confirmationsRequired;
    await sendTelegramDepositNotification(supabaseAdmin, player.id, transfer.amount, txHash, confirmations, configuration.confirmationsRequired, reviewReady);
    return jsonResponse({
      success: true, status: reviewReady ? 'pending_review' : 'awaiting_confirmations', depositId: deposit?.id,
      amount: transfer.amount, confirmations, requiredConfirmations: configuration.confirmationsRequired,
      message: reviewReady
        ? 'Deposit detected. Your BSC transaction has been submitted for verification. Your balance will update after approval.'
        : `Deposit detected. It is waiting for ${configuration.confirmationsRequired} BSC confirmations before administrator review.`,
    }, reviewReady ? 200 : 202);
  } catch (error) {
    console.error('BSC deposit verification error:', error);
    return jsonResponse({ error: 'BSC verification could not continue right now. Please wait a moment and try again.', code: 'verification_unavailable' }, 503);
  }
});
