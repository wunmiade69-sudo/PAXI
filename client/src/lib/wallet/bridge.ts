/**
 * Cross-chain bridging via the LI.FI aggregator API. No API key needed
 * for basic use (rate-limited per IP, fine for a wallet this size).
 *
 * LI.FI aggregates many underlying bridges (Stargate, Across, Hop, and
 * others) plus DEXs for any swap leg, and picks the best route the same
 * way Velora does for same-chain swaps in swap.ts.
 *
 * EVM-to-EVM only for now (Ethereum <-> BSC). Bridging to Solana isn't
 * offered even though LI.FI supports it, because this wallet doesn't
 * derive a real Solana address yet (see chains.ts / engine.ts) - sending
 * funds to a fabricated SOL address would mean losing them permanently,
 * so that destination is intentionally left out until SOL support lands.
 */
import { Contract, JsonRpcProvider, MaxUint256, formatUnits, parseUnits } from 'ethers';
import { NETWORKS, type AssetConfig } from './chains';
import { walletFromMnemonic } from './engine';
import { WALLET_FEE_ADDRESS, WALLET_FEE_BPS } from './swap';

export const NATIVE_TOKEN_ADDRESS_LIFI = '0x0000000000000000000000000000000000000000';
const LIFI_API = 'https://li.quest/v1';
const INTEGRATOR = 'paxiwallet';
const LIFI_FEE = WALLET_FEE_BPS / 10000; // LI.FI wants a decimal fraction, e.g. 0.003 = 0.3%

const ERC20_ABI = [
  'function allowance(address owner, address spender) view returns (uint256)',
  'function approve(address spender, uint256 amount) returns (bool)',
];

function tokenAddressFor(asset: AssetConfig): string {
  return asset.isNative ? NATIVE_TOKEN_ADDRESS_LIFI : asset.contractAddress!;
}

/** Only same-address EVM chains are offered - see file header for why SOL is excluded. */
export function isBridgeDestination(networkId: string): boolean {
  return NETWORKS[networkId]?.chainType === 'evm';
}

export interface BridgeQuote {
  raw: any; // full LI.FI quote, passed back verbatim when sending the tx
  srcAmountUnits: string;
  destAmountFormatted: string;
  destAmountMinFormatted: string;
  approvalAddress: string;
  transactionRequest: { to: string; data: string; value?: string; chainId: number };
  executionDurationSeconds: number;
  feeAmountFormatted: string; // in srcAsset units
  routeNames: string[]; // bridge + any DEX legs used, e.g. ["Stargate", "PancakeSwap"]
}

export async function fetchBridgeQuote(params: {
  fromNetworkId: string;
  toNetworkId: string;
  srcAsset: AssetConfig;
  destAsset: AssetConfig;
  amount: string; // human units of srcAsset
  userAddress: string;
  slippage: number; // decimal, e.g. 0.01 = 1%
}): Promise<BridgeQuote> {
  const { srcAsset, destAsset, userAddress } = params;
  const fromNetwork = NETWORKS[params.fromNetworkId];
  const toNetwork = NETWORKS[params.toNetworkId];
  if (!fromNetwork || fromNetwork.chainType !== 'evm') throw new Error('Bridging is only supported from EVM networks right now.');
  if (!isBridgeDestination(params.toNetworkId)) {
    throw new Error(`Bridging to ${toNetwork?.label ?? 'that network'} isn't supported yet - this wallet doesn't have a real address for it.`);
  }
  if (!fromNetwork.chainId || !toNetwork.chainId) throw new Error('Missing chain ID for this network.');

  const srcAmountUnits = parseUnits(params.amount, srcAsset.decimals).toString();
  const qs = new URLSearchParams({
    fromChain: String(fromNetwork.chainId),
    toChain: String(toNetwork.chainId),
    fromToken: tokenAddressFor(srcAsset),
    toToken: tokenAddressFor(destAsset),
    fromAddress: userAddress,
    toAddress: userAddress,
    fromAmount: srcAmountUnits,
    slippage: String(params.slippage),
    integrator: INTEGRATOR,
    fee: String(LIFI_FEE),
  });

  const res = await fetch(`${LIFI_API}/quote?${qs.toString()}`);
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new Error(body?.message || `Could not fetch a bridge quote (${res.status}). Try a different amount or pair.`);
  }
  const data = await res.json();
  const estimate = data.estimate;
  if (!estimate || !data.transactionRequest) throw new Error('No bridge route found for this pair.');

  const destAmountFormatted = formatUnits(estimate.toAmount, destAsset.decimals);
  const destAmountMinFormatted = formatUnits(estimate.toAmountMin, destAsset.decimals);
  const feeAmountFormatted = ((Number(params.amount) * WALLET_FEE_BPS) / 10000).toFixed(8);

  const routeNames = new Set<string>();
  if (data.toolDetails?.name) routeNames.add(data.toolDetails.name);
  for (const step of data.includedSteps ?? []) {
    if (step.toolDetails?.name) routeNames.add(step.toolDetails.name);
  }

  return {
    raw: data,
    srcAmountUnits,
    destAmountFormatted,
    destAmountMinFormatted,
    approvalAddress: estimate.approvalAddress,
    transactionRequest: data.transactionRequest,
    executionDurationSeconds: estimate.executionDuration ?? 0,
    feeAmountFormatted,
    routeNames: [...routeNames],
  };
}

async function getAllowance(rpcUrl: string, tokenAddress: string, owner: string, spender: string): Promise<bigint> {
  const provider = new JsonRpcProvider(rpcUrl);
  const contract = new Contract(tokenAddress, ERC20_ABI, provider);
  return contract.allowance(owner, spender);
}

export interface BridgeResult {
  approvalHash?: string;
  bridgeHash: string;
  explorerUrl?: string;
}

/** Approves if needed, then sends LI.FI's prebuilt transaction (which includes the wallet fee) as-is. */
export async function executeBridge(params: {
  mnemonic: string;
  fromNetworkId: string;
  srcAsset: AssetConfig;
  quote: BridgeQuote;
  userAddress: string;
  onStatus?: (status: 'approving' | 'bridging') => void;
}): Promise<BridgeResult> {
  const { srcAsset, quote, userAddress } = params;
  const network = NETWORKS[params.fromNetworkId];
  if (!network.rpcUrl) throw new Error(`${network.label} RPC is not configured yet`);

  const provider = new JsonRpcProvider(network.rpcUrl);
  const signer = walletFromMnemonic(params.mnemonic).connect(provider);

  let approvalHash: string | undefined;
  if (!srcAsset.isNative) {
    const tokenAddress = srcAsset.contractAddress!;
    const currentAllowance = await getAllowance(network.rpcUrl, tokenAddress, userAddress, quote.approvalAddress);
    if (currentAllowance < BigInt(quote.srcAmountUnits)) {
      params.onStatus?.('approving');
      const erc20 = new Contract(tokenAddress, ERC20_ABI, signer);
      const approveTx = await erc20.approve(quote.approvalAddress, MaxUint256);
      await approveTx.wait();
      approvalHash = approveTx.hash;
    }
  }

  params.onStatus?.('bridging');
  const tx = quote.transactionRequest;
  const bridgeTx = await signer.sendTransaction({
    to: tx.to,
    data: tx.data,
    value: tx.value ? BigInt(tx.value) : 0n,
  });

  return {
    approvalHash,
    bridgeHash: bridgeTx.hash,
    explorerUrl: network.explorerTx?.(bridgeTx.hash),
  };
}

export { WALLET_FEE_ADDRESS, WALLET_FEE_BPS };
