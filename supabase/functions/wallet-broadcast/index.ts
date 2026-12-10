import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { Transaction, getAddress } from 'npm:ethers@6.17.0';
import { corsHeaders } from '../_shared/cors.ts';

const CHAIN_ID = 56n;
const MAX_GAS_LIMIT = 200_000n;
const MAX_TOTAL_GAS_FEE_WEI = 5_000_000_000_000_000n; // 0.005 BNB hard ceiling.
const BUILTIN_TOKENS = new Set([
  '0x55d398326f99059ff775485246999027b3197955',
  '0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d',
  '0xc3997657c29fe0bcdea93016be778b8cf8ab3669',
]);
const BSC_PUBLIC_RPC = 'https://bsc-dataseed.bnbchain.org';
const ADDRESS_PATTERN = /^0x[a-f0-9]{40}$/;
const HASH_PATTERN = /^0x[a-f0-9]{64}$/;

type Player = { id: string; is_banned: boolean };

function json(body: unknown, status = 200, extraHeaders: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json', ...extraHeaders },
  });
}

function rpcUrl(): string {
  const configured = Deno.env.get('BSC_RPC_URL')?.trim();
  const candidate = configured || BSC_PUBLIC_RPC;
  const parsed = new URL(candidate);
  if (parsed.protocol !== 'https:') throw new Error('BSC_RPC_URL must use HTTPS.');
  return candidate;
}

async function rpc(url: string, method: string, params: unknown[]): Promise<unknown> {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error(`BSC RPC returned HTTP ${response.status}.`);
  const payload = await response.json() as { result?: unknown; error?: { code?: number; message?: string } };
  if (payload.error) {
    const message = payload.error.message ?? 'BSC RPC rejected the transaction.';
    if (/already known|known transaction|already imported/i.test(message)) return { alreadyKnown: true };
    throw new Error(message.slice(0, 220));
  }
  return payload.result;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed.', code: 'method_not_allowed' }, 405);

  try {
    const bearer = req.headers.get('Authorization') ?? '';
    const accessToken = bearer.startsWith('Bearer ') ? bearer.slice(7).trim() : bearer.trim();
    if (!accessToken) return json({ error: 'Sign in to use wallet transfers.', code: 'unauthorized' }, 401);

    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if (!supabaseUrl || !serviceRoleKey) return json({ error: 'Wallet transfer service is not configured.', code: 'server_misconfigured' }, 503);
    const admin = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: authData, error: authError } = await admin.auth.getUser(accessToken);
    if (authError || !authData.user) return json({ error: 'Your session has expired. Sign in again.', code: 'unauthorized' }, 401);

    const { data: player, error: playerError } = await admin.from('users')
      .select('id, is_banned').eq('auth_user_id', authData.user.id).maybeSingle();
    if (playerError || !player) return json({ error: 'PAXI account not found.', code: 'account_not_found' }, 403);
    if ((player as Player).is_banned) return json({ error: 'This account cannot use wallet transfers.', code: 'account_restricted' }, 403);

    let body: Record<string, unknown>;
    try { body = await req.json() as Record<string, unknown>; }
    catch { return json({ error: 'Invalid request body.', code: 'invalid_body' }, 400); }

    if (body.action === 'history') {
      const walletAddress = typeof body.walletAddress === 'string' ? body.walletAddress.toLowerCase() : '';
      if (!/^0x[a-f0-9]{40}$/.test(walletAddress)) return json({ error: 'A valid wallet address is required.', code: 'invalid_wallet_address' }, 400);
      const { data: savedRows, error: historyError } = await admin.from('wallet_onchain_transactions')
        .select('wallet_address,transaction_hash,recipient_address,asset_type,asset_contract,amount_base_units,created_at,receipt_status,block_number')
        .eq('user_id', player.id).eq('wallet_address', walletAddress).order('created_at', { ascending: false }).limit(50);
      if (historyError) return json({ error: 'Recent wallet transactions could not be loaded.', code: 'history_unavailable' }, 503);

      // Binplorer has a free shared development key and free personal keys.
      // Keep the key on the server; never expose it to the Mini App bundle.
      const configuredApiKey = Deno.env.get('BINPLORER_API_KEY')?.trim();
      const apiKey = configuredApiKey || 'freekey';
      const rateLimitFunction = configuredApiKey ? 'consume_wallet_activity_query_limit_personal' : 'consume_wallet_activity_query_limit';
      const { data: queryLimit, error: queryLimitError } = await admin.rpc(rateLimitFunction, { p_user_id: player.id });
      if (queryLimitError || !queryLimit || typeof queryLimit !== 'object') return json({ error: 'Wallet history rate limit could not be checked.', code: 'history_rate_limit_unavailable' }, 503);
      const limit = queryLimit as { allowed?: boolean; retryAfterSeconds?: number };
      if (limit.allowed !== true) {
        const retry = Math.max(1, Math.min(86400, Number(limit.retryAfterSeconds) || 60));
        return json({ error: 'Wallet history refresh limit reached. Please wait before refreshing again.', code: 'history_rate_limited', retryAfterSeconds: retry }, 429, { 'Retry-After': String(retry) });
      }

      type BinplorerTokenInfo = { address?: string; symbol?: string; decimals?: string | number };
      type BinplorerNativeRow = { timestamp?: number | string; from?: string; to?: string; hash?: string; rawValue?: string; value?: string; success?: boolean | string };
      type BinplorerTokenRow = { timestamp?: number | string; transactionHash?: string; tokenInfo?: BinplorerTokenInfo; type?: string; address?: string; from?: string; to?: string; value?: string };
      const binplorerRequest = async <T>(method: 'getAddressTransactions' | 'getAddressHistory'): Promise<T> => {
        const url = new URL(`https://api.binplorer.com/${method}/${walletAddress}`);
        for (const [key, value] of Object.entries({ apiKey, limit: '100', type: 'transfer', showZeroValues: 'false' })) url.searchParams.set(key, value);
        const response = await fetch(url, { signal: AbortSignal.timeout(18_000) });
        if (!response.ok) throw new Error(`Binplorer API returned HTTP ${response.status}.`);
        const payload = await response.json();
        if (payload && typeof payload === 'object' && 'error' in payload) {
          const error = (payload as { error?: { message?: string } }).error;
          throw new Error(error?.message || 'Binplorer did not return wallet activity.');
        }
        return payload as T;
      };

      try {
        const [nativeRows, tokenPayload] = await Promise.all([
          binplorerRequest<BinplorerNativeRow[]>('getAddressTransactions'),
          binplorerRequest<{ operations?: BinplorerTokenRow[] }>('getAddressHistory'),
        ]);
        const indexed: Array<Record<string, unknown>> = [];
        for (const row of Array.isArray(nativeRows) ? nativeRows : []) {
          const hash = String(row.hash ?? '').toLowerCase();
          const from = String(row.from ?? '').toLowerCase(), to = String(row.to ?? '').toLowerCase();
          const amount = String(row.rawValue ?? row.value ?? '0');
          const timestamp = Number(row.timestamp);
          if (!/^0x[a-f0-9]{64}$/.test(hash) || !ADDRESS_PATTERN.test(from) || !ADDRESS_PATTERN.test(to) || !/^\d+$/.test(amount) || BigInt(amount) <= 0n || !Number.isFinite(timestamp)) continue;
          const success = row.success === false || row.success === 'false' ? false : true;
          indexed.push({ wallet_address: walletAddress, transaction_hash: hash, recipient_address: to, from_address: from, asset_type: 'native', asset_contract: null, amount_base_units: amount, direction: from === walletAddress ? 'sent' : 'received', symbol: 'BNB', decimals: 18, created_at: new Date(timestamp * 1000).toISOString(), receipt_status: success ? 'confirmed' : 'failed', event_index: 'native' });
        }
        const operations = Array.isArray(tokenPayload?.operations) ? tokenPayload.operations : [];
        operations.forEach((row, operationIndex) => {
          const hash = String(row.transactionHash ?? '').toLowerCase();
          const from = String(row.from ?? '').toLowerCase(), to = String(row.to ?? '').toLowerCase();
          const contract = String(row.tokenInfo?.address ?? row.address ?? '').toLowerCase();
          const amount = String(row.value ?? '0');
          const timestamp = Number(row.timestamp);
          const decimals = Number(row.tokenInfo?.decimals ?? 18);
          if (row.type && row.type !== 'transfer') return;
          if (!/^0x[a-f0-9]{64}$/.test(hash) || !ADDRESS_PATTERN.test(from) || !ADDRESS_PATTERN.test(to) || !ADDRESS_PATTERN.test(contract) || !/^\d+$/.test(amount) || BigInt(amount) <= 0n || !Number.isFinite(timestamp)) return;
          indexed.push({ wallet_address: walletAddress, transaction_hash: hash, recipient_address: to, from_address: from, asset_type: 'token', asset_contract: contract, amount_base_units: amount, direction: from === walletAddress ? 'sent' : 'received', symbol: String(row.tokenInfo?.symbol ?? 'TOKEN').slice(0, 24), decimals: Number.isInteger(decimals) && decimals >= 0 && decimals <= 36 ? decimals : 18, created_at: new Date(timestamp * 1000).toISOString(), receipt_status: 'confirmed', event_index: `token-${operationIndex}` });
        });

        const merged = new Map<string, Record<string, unknown>>();
        for (const row of indexed) {
          const key = [row.transaction_hash, row.asset_contract ?? 'native', String(row.from_address ?? '').toLowerCase(), String(row.recipient_address ?? '').toLowerCase(), row.event_index ?? ''].join(':');
          merged.set(key, row);
        }
        for (const saved of (savedRows ?? []) as Array<Record<string, unknown>>) {
          const key = [saved.transaction_hash, saved.asset_contract ?? 'native', walletAddress, String(saved.recipient_address ?? '').toLowerCase()];
          const alreadyIndexed = [...merged.values()].some(row => row.transaction_hash === saved.transaction_hash && row.asset_contract === saved.asset_contract && row.recipient_address === saved.recipient_address);
          if (!alreadyIndexed) merged.set([...key, 'submitted'].join(':'), { ...saved, direction: 'sent', from_address: walletAddress, symbol: saved.asset_type === 'native' ? 'BNB' : 'BEP-20', decimals: 18 });
        }
        const transactions = [...merged.values()].sort((a, b) => new Date(String(b.created_at)).getTime() - new Date(String(a.created_at)).getTime()).slice(0, 100);
        return json({ transactions, incomingActivityAvailable: true, explorerError: null, explorer: 'Binplorer', explorerAttribution: 'Powered by Binplorer API' });
      } catch (error) {
        console.error('Wallet explorer history lookup failed', error instanceof Error ? error.message : 'unknown error');
        return json({ transactions: (savedRows ?? []).map((row: Record<string, unknown>) => ({ ...row, direction: 'sent', from_address: walletAddress, symbol: row.asset_type === 'native' ? 'BNB' : undefined, decimals: row.asset_type === 'native' ? 18 : undefined })), incomingActivityAvailable: false, explorerError: 'Full wallet activity is temporarily unavailable from Binplorer. PAXI-submitted sends remain available below.', explorer: 'Binplorer' });
      }
    }

    if (body.action === 'receipt') {
      const transactionHash = typeof body.transactionHash === 'string' ? body.transactionHash.toLowerCase() : '';
      if (!/^0x[a-f0-9]{64}$/.test(transactionHash)) return json({ error: 'A valid transaction hash is required.', code: 'invalid_transaction_hash' }, 400);
      const { data: queryLimit, error: queryLimitError } = await admin.rpc('consume_wallet_receipt_query_limit', { p_user_id: player.id });
      if (queryLimitError || !queryLimit || typeof queryLimit !== 'object') return json({ error: 'Receipt lookup rate limit could not be checked.', code: 'receipt_rate_limit_unavailable' }, 503);
      const limit = queryLimit as { allowed?: boolean; retryAfterSeconds?: number };
      if (limit.allowed !== true) {
        const retry = Math.max(1, Math.min(86400, Number(limit.retryAfterSeconds) || 60));
        return json({ error: 'Receipt lookup limit reached. Please wait before checking again.', code: 'history_rate_limited', retryAfterSeconds: retry }, 429, { 'Retry-After': String(retry) });
      }
      const rpcEndpoint = rpcUrl(), chain = await rpc(rpcEndpoint, 'eth_chainId', []);
      if (typeof chain !== 'string' || BigInt(chain) !== CHAIN_ID) return json({ error: 'Receipt provider is not connected to BNB Smart Chain mainnet.', code: 'rpc_wrong_chain' }, 503);
      const [rawReceipt, rawTransaction] = await Promise.all([rpc(rpcEndpoint, 'eth_getTransactionReceipt', [transactionHash]), rpc(rpcEndpoint, 'eth_getTransactionByHash', [transactionHash])]);
      const transaction = rawTransaction as Record<string, unknown> | null, receipt = rawReceipt as Record<string, unknown> | null;
      const explorerUrl = 'https://bscscan.com/tx/' + transactionHash, checkedAt = new Date().toISOString();
      if (!transaction && !receipt) return json({ transactionHash, status: 'not_found', fromAddress: '', toAddress: '', blockNumber: null, confirmations: 0, gasUsed: null, effectiveGasPriceWei: null, actualFeeWei: null, timestamp: null, explorerUrl, checkedAt });
      const input = typeof transaction?.input === 'string' ? transaction.input.toLowerCase() : '0x';
      let toAddress = typeof transaction?.to === 'string' ? transaction.to : '';
      if (input.startsWith('0xa9059cbb') && input.length >= 74) { const word = input.slice(10, 74); if (/^0{24}[a-f0-9]{40}$/.test(word)) toAddress = '0x' + word.slice(24); }
      const fromAddress = typeof transaction?.from === 'string' ? transaction.from : '';
      if (!receipt) return json({ transactionHash, status: 'pending', fromAddress, toAddress, blockNumber: null, confirmations: 0, gasUsed: null, effectiveGasPriceWei: null, actualFeeWei: null, timestamp: null, explorerUrl, checkedAt });
      const receiptStatus = String(receipt.status ?? '').toLowerCase() === '0x1' ? 'confirmed' : String(receipt.status ?? '').toLowerCase() === '0x0' ? 'failed' : 'pending';
      const blockNumber = typeof receipt.blockNumber === 'string' ? Number(BigInt(receipt.blockNumber)) : null;
      const gasUsed = typeof receipt.gasUsed === 'string' ? BigInt(receipt.gasUsed) : null;
      const gasPrice = typeof receipt.effectiveGasPrice === 'string' ? BigInt(receipt.effectiveGasPrice) : (typeof transaction?.gasPrice === 'string' ? BigInt(transaction.gasPrice) : null);
      const actualFee = gasUsed !== null && gasPrice !== null ? gasUsed * gasPrice : null;
      let confirmations = 0, timestamp: string | null = null;
      if (blockNumber !== null && Number.isFinite(blockNumber)) {
        const [latestHex, block] = await Promise.all([rpc(rpcEndpoint, 'eth_blockNumber', []), rpc(rpcEndpoint, 'eth_getBlockByNumber', ['0x' + blockNumber.toString(16), false])]);
        if (typeof latestHex === 'string') confirmations = Math.max(0, Number(BigInt(latestHex)) - blockNumber + 1);
        const blockTime = (block as Record<string, unknown> | null)?.timestamp;
        if (typeof blockTime === 'string') timestamp = new Date(Number(BigInt(blockTime)) * 1000).toISOString();
      }
      const update = { receipt_status: receiptStatus, block_number: blockNumber, gas_used: gasUsed?.toString() ?? null, effective_gas_price_wei: gasPrice?.toString() ?? null, actual_fee_wei: actualFee?.toString() ?? null, confirmed_at: receiptStatus === 'pending' ? null : timestamp, last_receipt_checked_at: checkedAt };
      const { error: updateError } = await admin.from('wallet_onchain_transactions').update(update).eq('user_id', player.id).eq('transaction_hash', transactionHash);
      if (updateError) console.error('Wallet receipt cache update failed', updateError.message);
      return json({ transactionHash, status: receiptStatus, fromAddress, toAddress, blockNumber, confirmations, gasUsed: update.gas_used, effectiveGasPriceWei: update.effective_gas_price_wei, actualFeeWei: update.actual_fee_wei, timestamp, explorerUrl, checkedAt });
    }

    if (body.action !== 'broadcast') return json({ error: 'Unsupported wallet action.', code: 'invalid_action' }, 400);
    const raw = typeof body.signedTransaction === 'string' ? body.signedTransaction.trim() : '';
    if (!raw || raw.length > 12_000 || !/^0x[0-9a-fA-F]+$/.test(raw)) {
      return json({ error: 'A valid signed transaction is required.', code: 'invalid_signed_transaction' }, 400);
    }

    let transaction: Transaction;
    try { transaction = Transaction.from(raw); }
    catch { return json({ error: 'The signed transaction could not be decoded.', code: 'invalid_signed_transaction' }, 422); }

    const sender = transaction.from?.toLowerCase();
    const target = transaction.to?.toLowerCase();
    if (!sender || !ADDRESS_PATTERN.test(sender) || !target || !ADDRESS_PATTERN.test(target) || target === '0x0000000000000000000000000000000000000000') {
      return json({ error: 'Only signed transfers to a valid non-zero recipient are supported.', code: 'unsupported_transaction' }, 422);
    }
    if (transaction.chainId !== CHAIN_ID) return json({ error: 'This transaction is not signed for BNB Smart Chain mainnet.', code: 'wrong_chain' }, 422);
    if (transaction.type !== 0 && transaction.type !== 2) return json({ error: 'Unsupported transaction format.', code: 'unsupported_transaction_type' }, 422);
    if (transaction.gasLimit <= 0n || transaction.gasLimit > MAX_GAS_LIMIT) return json({ error: 'The transaction gas limit exceeds the wallet safety ceiling.', code: 'gas_limit_exceeded' }, 422);
    const gasPrice = transaction.gasPrice ?? transaction.maxFeePerGas;
    if (!gasPrice || gasPrice <= 0n || transaction.gasLimit * gasPrice > MAX_TOTAL_GAS_FEE_WEI) {
      return json({ error: 'The estimated network fee is above the wallet safety ceiling of 0.005 BNB. Refresh the estimate and try again later.', code: 'gas_fee_too_high' }, 422);
    }

    let recipient: string;
    let assetType: 'native' | 'token';
    let assetContract: string | null = null;
    let amountBaseUnits: string;
    if (transaction.data === '0x') {
      if (transaction.value <= 0n) return json({ error: 'The BNB transfer amount must be greater than zero.', code: 'zero_amount' }, 422);
      recipient = target;
      assetType = 'native';
      amountBaseUnits = transaction.value.toString();
    } else {
      const data = transaction.data.toLowerCase();
      // Only the standard ERC-20/BEP-20 transfer(address,uint256) selector is accepted.
      if (data.slice(0, 10) !== '0xa9059cbb' || data.length !== 138 || transaction.value !== 0n) {
        return json({ error: 'Only standard BEP-20 token transfers are supported. Contract approvals and other calls are disabled.', code: 'unsupported_token_call' }, 422);
      }
      const addressWord = data.slice(10, 74);
      if (!/^0{24}[a-f0-9]{40}$/.test(addressWord)) return json({ error: 'Invalid token recipient address.', code: 'invalid_recipient' }, 422);
      try { recipient = getAddress(`0x${addressWord.slice(24)}`).toLowerCase(); }
      catch { return json({ error: 'Invalid token recipient address.', code: 'invalid_recipient' }, 422); }
      if (recipient === '0x0000000000000000000000000000000000000000') return json({ error: 'The zero address cannot receive tokens.', code: 'invalid_recipient' }, 422);
      const amount = BigInt(`0x${data.slice(74, 138)}`);
      if (amount <= 0n) return json({ error: 'The token transfer amount must be greater than zero.', code: 'zero_amount' }, 422);
      assetType = 'token';
      assetContract = target;
      amountBaseUnits = amount.toString();

      const { data: savedTokens, error: tokenError } = await admin.from('user_wallet_custom_tokens')
        .select('token_address').eq('user_id', player.id).eq('chain_id', 56);
      if (tokenError) return json({ error: 'Your saved token list could not be verified.', code: 'token_list_unavailable' }, 503);
      const permitted = new Set([...BUILTIN_TOKENS, ...(savedTokens ?? []).map(row => String(row.token_address).toLowerCase())]);
      if (!permitted.has(target)) return json({ error: 'Add and verify this BEP-20 token in your wallet before sending it.', code: 'token_not_registered' }, 403);
    }

    const txHash = transaction.hash?.toLowerCase();
    if (!txHash || !HASH_PATTERN.test(txHash)) return json({ error: 'The signed transaction hash is invalid.', code: 'invalid_transaction_hash' }, 422);

    const { data: rateResult, error: rateError } = await admin.rpc('consume_wallet_transaction_rate_limit', {
      p_user_id: player.id,
      p_wallet_address: sender,
      p_transaction_hash: txHash,
    });
    if (rateError || !rateResult || typeof rateResult !== 'object') {
      return json({ error: 'Wallet safety limits could not be checked. No transaction was broadcast.', code: 'rate_limit_unavailable' }, 503);
    }
    const rate = rateResult as { allowed?: boolean; duplicate?: boolean; reason?: string; retryAfterSeconds?: number };
    if (rate.allowed !== true) {
      const retry = Math.max(1, Math.min(86_400, Number(rate.retryAfterSeconds) || 60));
      return json({ error: 'Wallet transaction rate limit reached. Please wait before sending again.', code: 'transaction_rate_limited', retryAfterSeconds: retry, reason: rate.reason }, 429, { 'Retry-After': String(retry) });
    }

    let url: string;
    try { url = rpcUrl(); }
    catch { return json({ error: 'BSC transaction broadcasting is not configured.', code: 'bsc_rpc_unavailable' }, 503); }

    try {
      const chainIdResult = await rpc(url, 'eth_chainId', []);
      if (typeof chainIdResult !== 'string' || BigInt(chainIdResult) !== CHAIN_ID) {
        return json({ error: 'Configured RPC endpoint is not connected to BNB Smart Chain mainnet. No transaction was broadcast.', code: 'rpc_wrong_chain' }, 503);
      }
      const rpcResult = await rpc(url, 'eth_sendRawTransaction', [raw]);
      if (typeof rpcResult === 'string' && rpcResult.toLowerCase() !== txHash) {
        return json({ error: 'BSC RPC returned a different transaction hash.', code: 'broadcast_hash_mismatch' }, 502);
      }
      if (typeof rpcResult !== 'string' && !(rpcResult && typeof rpcResult === 'object' && (rpcResult as { alreadyKnown?: boolean }).alreadyKnown)) {
        return json({ error: 'BSC RPC did not confirm transaction submission.', code: 'broadcast_unconfirmed' }, 502);
      }
    } catch (error) {
      console.error('BSC transaction broadcast failed', error instanceof Error ? error.message : 'unknown error');
      return json({ error: error instanceof Error ? error.message : 'BSC rejected the transaction.', code: 'broadcast_failed' }, 502);
    }

    const { error: historyError } = await admin.from('wallet_onchain_transactions').upsert({
      user_id: player.id,
      wallet_address: sender,
      transaction_hash: txHash,
      recipient_address: recipient,
      asset_type: assetType,
      asset_contract: assetContract,
      amount_base_units: amountBaseUnits,
    }, { onConflict: 'transaction_hash', ignoreDuplicates: true });
    if (historyError) console.error('Wallet send history write failed', historyError.message);

    return json({
      transactionHash: txHash,
      status: 'submitted',
      chainId: 56,
      explorerUrl: `https://bscscan.com/tx/${txHash}`,
      rateLimit: { shortWindow: '5 submissions per 10 minutes', dailyAccount: '30 submissions per 24 hours', dailyWallet: '20 submissions per 24 hours' },
    });
  } catch (error) {
    console.error('Wallet broadcast service failed', error instanceof Error ? error.message : 'unknown error');
    return json({ error: 'Wallet broadcast service is temporarily unavailable.', code: 'wallet_broadcast_error' }, 503);
  }
});
