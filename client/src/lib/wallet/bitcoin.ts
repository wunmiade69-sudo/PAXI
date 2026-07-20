/**
 * Bitcoin support - a genuinely different model from EVM/Solana (UTXOs,
 * not accounts), so it gets its own file rather than slotting into
 * balances.ts/send.ts's existing shapes.
 *
 * Uses Blockstream's public esplora API (https://blockstream.info/api) for
 * balance, UTXOs, fee estimates, and broadcasting - routed through our own
 * server proxy (server/_core/blockscoutProxy.ts) rather than called
 * directly from the browser, for the same CORS reasons as the EVM history
 * indexer.
 */
import * as bitcoin from 'bitcoinjs-lib';
import { deriveBitcoinKeyPair } from './engine';

const ESPLORA_BASE = 'https://blockstream.info/api';

export function proxied(path: string): string {
  return `/api/blockscout-proxy?url=${encodeURIComponent(`${ESPLORA_BASE}${path}`)}`;
}

export interface Utxo {
  txid: string;
  vout: number;
  value: number; // satoshis
}

/** Balance in BTC (not satoshis) - confirmed + unconfirmed funds minus spent. */
export async function fetchBitcoinBalance(address: string): Promise<number | null> {
  try {
    const res = await fetch(proxied(`/address/${address}`));
    if (!res.ok) return null;
    const data = await res.json();
    const satoshis =
      data.chain_stats.funded_txo_sum -
      data.chain_stats.spent_txo_sum +
      data.mempool_stats.funded_txo_sum -
      data.mempool_stats.spent_txo_sum;
    return satoshis / 1e8;
  } catch (err) {
    console.warn('Bitcoin balance fetch failed:', err);
    return null;
  }
}

export async function fetchUtxos(address: string): Promise<Utxo[]> {
  const res = await fetch(proxied(`/address/${address}/utxo`));
  if (!res.ok) throw new Error('Could not fetch Bitcoin UTXOs.');
  const data = await res.json();
  return data.map((u: any) => ({ txid: u.txid, vout: u.vout, value: u.value }));
}

/** Sat/vByte fee rate targeting ~6-block (roughly 1 hour) confirmation. */
export async function fetchFeeRate(): Promise<number> {
  try {
    const res = await fetch(proxied('/fee-estimates'));
    if (!res.ok) return 10; // sane fallback if the endpoint is briefly unavailable
    const data = await res.json();
    return Math.ceil(data['6'] ?? 10);
  } catch {
    return 10;
  }
}

export async function fetchPrevTxHex(txid: string): Promise<string> {
  const res = await fetch(proxied(`/tx/${txid}/hex`));
  if (!res.ok) throw new Error(`Could not fetch previous transaction ${txid}.`);
  return res.text();
}

/** Rough, conservative vByte estimate for a P2WPKH-only transaction - used to
 * compute the fee before the transaction is actually built. Slightly
 * overestimating is intentional: a stuck-forever underpaid tx is worse than
 * a slightly larger fee. */
export function estimateVBytes(inputCount: number, outputCount: number): number {
  return 11 + inputCount * 68 + outputCount * 31;
}

export async function sendBitcoinAsset(params: {
  mnemonic: string;
  toAddress: string;
  amountBtc: string;
}): Promise<{ hash: string; explorerUrl?: string }> {
  const keyPair = deriveBitcoinKeyPair(params.mnemonic);
  const { address: fromAddress } = bitcoin.payments.p2wpkh({
    pubkey: Buffer.from(keyPair.publicKey),
    network: bitcoin.networks.bitcoin,
  });
  if (!fromAddress) throw new Error('Could not derive sending address.');

  const amountSats = Math.round(Number(params.amountBtc) * 1e8);
  if (!Number.isFinite(amountSats) || amountSats <= 0) throw new Error('Enter a valid amount.');

  const [utxos, feeRate] = await Promise.all([fetchUtxos(fromAddress), fetchFeeRate()]);
  if (utxos.length === 0) throw new Error('No spendable Bitcoin found in this wallet.');

  // Simple oldest-first coin selection until the target + estimated fee is covered.
  utxos.sort((a, b) => b.value - a.value);
  const selected: Utxo[] = [];
  let total = 0;
  for (const utxo of utxos) {
    selected.push(utxo);
    total += utxo.value;
    const estimatedFee = estimateVBytes(selected.length, 2) * feeRate;
    if (total >= amountSats + estimatedFee) break;
  }

  const estimatedFee = estimateVBytes(selected.length, 2) * feeRate;
  if (total < amountSats + estimatedFee) {
    throw new Error('Insufficient BTC balance to cover the amount plus network fee.');
  }

  const psbt = new bitcoin.Psbt({ network: bitcoin.networks.bitcoin });

  for (const utxo of selected) {
    const prevTxHex = await fetchPrevTxHex(utxo.txid);
    const prevTx = bitcoin.Transaction.fromHex(prevTxHex);
    psbt.addInput({
      hash: utxo.txid,
      index: utxo.vout,
      witnessUtxo: { script: prevTx.outs[utxo.vout].script, value: utxo.value },
    });
  }

  psbt.addOutput({ address: params.toAddress, value: amountSats });

  const change = total - amountSats - estimatedFee;
  if (change > 546) {
    // Above Bitcoin's "dust" threshold - otherwise just let it go to the miner as extra fee.
    psbt.addOutput({ address: fromAddress, value: change });
  }

  selected.forEach((_, i) => psbt.signInput(i, keyPair));
  psbt.finalizeAllInputs();

  const txHex = psbt.extractTransaction().toHex();

  const broadcastRes = await fetch(proxied('/tx'), {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain' },
    body: txHex,
  });
  if (!broadcastRes.ok) {
    const errText = await broadcastRes.text().catch(() => '');
    throw new Error(`Broadcast failed: ${errText || broadcastRes.statusText}`);
  }
  const txid = (await broadcastRes.text()).trim();

  return { hash: txid, explorerUrl: `https://blockstream.info/tx/${txid}` };
}
