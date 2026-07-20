import { ethers } from "ethers";
import { ENV } from "./_core/env";

/**
 * Public RPC per EVM network we accept fees/tasks on, plus that network's
 * USDT/USDC contract addresses (fees must be paid in one of these - see note
 * below about why native-currency fees aren't supported yet).
 * Mirrors the `id`s in client/src/lib/wallet/chains.ts - keep in sync if you
 * add a network there.
 */
const FEE_NETWORKS: Record<string, { rpcUrl: string; stablecoins: Record<string, string> }> = {
  ethereum: {
    rpcUrl: "https://ethereum-rpc.publicnode.com",
    stablecoins: {
      USDT: "0xdAC17F958D2ee523a2206206994597C13D831ec",
      USDC: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48",
    },
  },
  bsc: {
    rpcUrl: "https://bsc-rpc.publicnode.com",
    stablecoins: {
      USDT: "0x55d398326f99059fF775485246999027B3197955",
      USDC: "0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d",
    },
  },
};

const TRANSFER_TOPIC = ethers.id("Transfer(address,address,uint256)");
const USD_DECIMALS = 6; // true for USDT & USDC on both networks above
const ERC20_DECIMALS_ABI = ["function decimals() view returns (uint8)"];

export type FeeVerificationResult = { ok: true } | { ok: false; reason: string };

function getProvider(network: string): { provider: ethers.JsonRpcProvider; cfg: (typeof FEE_NETWORKS)[string] } | null {
  const cfg = FEE_NETWORKS[network];
  if (!cfg) return null;
  return { provider: new ethers.JsonRpcProvider(cfg.rpcUrl), cfg };
}

function addressFromTopic(topic: string): string {
  return ethers.getAddress(`0x${topic.slice(26)}`).toLowerCase();
}

/**
 * Confirms `txHash` is a real, already-mined USDT or USDC transfer of at
 * least `minUsd` to the Paxi treasury address, on the given network.
 * Used for listing fees, creation fees, and campaign pool funding.
 * Never trust a client-supplied tx hash for anything financial without this.
 */
export async function verifyFeePayment(network: string, txHash: string, minUsd: number): Promise<FeeVerificationResult> {
  const net = getProvider(network);
  if (!net) return { ok: false, reason: `Fee payments aren't supported on "${network}" yet.` };
  if (!ENV.paxiTreasuryAddress) return { ok: false, reason: "Treasury address not configured on the server." };

  let receipt: ethers.TransactionReceipt | null;
  try {
    receipt = await net.provider.getTransactionReceipt(txHash);
  } catch {
    return { ok: false, reason: "Couldn't reach the network to verify that transaction." };
  }
  if (!receipt) return { ok: false, reason: "Transaction not found (or not confirmed yet)." };
  if (receipt.status !== 1) return { ok: false, reason: "That transaction failed on-chain." };

  const stablecoinAddresses = new Set(Object.values(net.cfg.stablecoins).map((a) => a.toLowerCase()));
  const treasury = ENV.paxiTreasuryAddress.toLowerCase();
  const minUnits = BigInt(Math.round(minUsd * 10 ** USD_DECIMALS));

  for (const log of receipt.logs) {
    if (log.topics[0] !== TRANSFER_TOPIC) continue;
    if (!stablecoinAddresses.has(log.address.toLowerCase())) continue;
    if (addressFromTopic(log.topics[2]) !== treasury) continue;
    if (BigInt(log.data) >= minUnits) return { ok: true };
  }

  return { ok: false, reason: `No USDT/USDC transfer of at least $${minUsd} to the Paxi address was found in that transaction.` };
}

/**
 * Confirms `txHash` is a real, mined, successful transaction sent BY
 * `walletAddress` that transferred at least `minHumanAmount` units of
 * `tokenContractAddress` (human units, e.g. "50", not raw base units -
 * decimals are looked up on-chain). Used for campaign task proof
 * ("trade at least X of this token").
 *
 * LIMITATION: this only proves *a* transfer of that size happened in a tx
 * the wallet signed - it can't fully distinguish "swapped through Paxi" from
 * "sent tokens to a friend". Good enough as an anti-fake-entry check for a
 * launch; if campaigns get valuable enough to attract abuse, tighten this to
 * also require the tx `to` address matches Paxi's known swap router/aggregator
 * contract for that network.
 */
export async function verifyTokenTransferProof(
  network: string,
  txHash: string,
  tokenContractAddress: string,
  walletAddress: string,
  minHumanAmount: string,
): Promise<FeeVerificationResult> {
  const net = getProvider(network);
  if (!net) return { ok: false, reason: `"${network}" isn't supported for task verification yet.` };

  let receipt: ethers.TransactionReceipt | null;
  try {
    receipt = await net.provider.getTransactionReceipt(txHash);
  } catch {
    return { ok: false, reason: "Couldn't reach the network to verify that transaction." };
  }
  if (!receipt) return { ok: false, reason: "Transaction not found (or not confirmed yet)." };
  if (receipt.status !== 1) return { ok: false, reason: "That transaction failed on-chain." };
  if (receipt.from.toLowerCase() !== walletAddress.toLowerCase()) {
    return { ok: false, reason: "That transaction wasn't sent from the wallet address on your account." };
  }

  let decimals = 18;
  try {
    const token = new ethers.Contract(tokenContractAddress, ERC20_DECIMALS_ABI, net.provider);
    decimals = Number(await token.decimals());
  } catch {
    return { ok: false, reason: "Couldn't read the task token's contract - check the address." };
  }

  const minUnits = ethers.parseUnits(minHumanAmount, decimals);
  const wallet = walletAddress.toLowerCase();
  const tokenAddr = tokenContractAddress.toLowerCase();

  for (const log of receipt.logs) {
    if (log.topics[0] !== TRANSFER_TOPIC) continue;
    if (log.address.toLowerCase() !== tokenAddr) continue;
    const from = addressFromTopic(log.topics[1]);
    const to = addressFromTopic(log.topics[2]);
    if (from !== wallet && to !== wallet) continue;
    if (BigInt(log.data) >= minUnits) return { ok: true };
  }

  return { ok: false, reason: `That transaction doesn't show a transfer of at least ${minHumanAmount} of this token.` };
}
