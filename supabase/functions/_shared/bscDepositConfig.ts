const ADDRESS_PATTERN = /^0x[a-fA-F0-9]{40}$/;

export const BSC_MAINNET_CHAIN_ID = 56;

export interface BscDepositConfiguration {
  rpcUrl: string;
  bscScanApiKey: string;
  chainId: number;
  usdtContract: string;
  depositAddress: string;
  confirmationsRequired: number;
}

function normalizeAddress(value: string | undefined): string | null {
  const candidate = value?.trim() ?? '';
  return ADDRESS_PATTERN.test(candidate) ? candidate.toLowerCase() : null;
}

/**
 * Reads the sole BSC deposit configuration authority. No browser value,
 * database global setting, legacy variable, or fallback address is accepted.
 */
export function readBscDepositConfiguration(): BscDepositConfiguration | null {
  const rpcUrl = Deno.env.get('BSC_RPC_URL')?.trim() ?? '';
  const bscScanApiKey = Deno.env.get('BSCSCAN_API_KEY')?.trim() ?? '';
  const chainId = Number(Deno.env.get('BSC_CHAIN_ID'));
  const usdtContract = normalizeAddress(Deno.env.get('BSC_USDT_CONTRACT'));
  const depositAddress = normalizeAddress(Deno.env.get('BSC_DEPOSIT_ADDRESS'));
  const confirmationsRequired = Number(Deno.env.get('BSC_CONFIRMATIONS_REQUIRED'));

  let rpcIsHttps = false;
  try {
    rpcIsHttps = new URL(rpcUrl).protocol === 'https:';
  } catch {
    rpcIsHttps = false;
  }

  if (
    !rpcIsHttps ||
    !bscScanApiKey ||
    chainId !== BSC_MAINNET_CHAIN_ID ||
    !usdtContract ||
    !depositAddress ||
    !Number.isInteger(confirmationsRequired) ||
    confirmationsRequired < 1 ||
    confirmationsRequired > 250
  ) {
    return null;
  }

  return {
    rpcUrl,
    bscScanApiKey,
    chainId,
    usdtContract,
    depositAddress,
    confirmationsRequired,
  };
}
