import { getAddress, Interface, JsonRpcProvider, Wallet, formatUnits, isAddress, parseUnits } from 'ethers';

const DB_NAME = 'paxi-miniapp-wallet-vault';
const DB_VERSION = 1;
const STORE_NAME = 'wallet-vaults';
const BSC_VAULT_KEY = 'bsc-mainnet';

export interface StoredWalletSummary {
  address: string;
  createdAt: string;
}

export interface OnchainTokenBalance {
  address: string;
  name: string;
  symbol: string;
  decimals: number;
  rawBalance: string;
  isCustom: boolean;
  error?: string;
}

export interface OnchainBalances {
  chainId: 56;
  nativeBalanceWei: string;
  tokens: OnchainTokenBalance[];
  blockNumber: number;
  fetchedAt: string;
  isStale?: boolean;
  cacheSource?: 'network' | 'device-cache' | 'stale-cache' | 'server-cache' | 'mixed';
}

function openVaultDb(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('Secure device storage is unavailable in this browser.'));
  }
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Could not open secure wallet storage.'));
    request.onblocked = () => reject(new Error('Wallet storage is busy. Close other PAXI tabs and try again.'));
  });
}

async function readKeystore(): Promise<string | null> {
  const db = await openVaultDb();
  try {
    return await new Promise((resolve, reject) => {
      const request = db.transaction(STORE_NAME, 'readonly').objectStore(STORE_NAME).get(BSC_VAULT_KEY);
      request.onsuccess = () => resolve(typeof request.result === 'string' ? request.result : null);
      request.onerror = () => reject(request.error ?? new Error('Could not read the local wallet.'));
    });
  } finally {
    db.close();
  }
}

async function writeKeystore(keystore: string): Promise<void> {
  const db = await openVaultDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const request = db.transaction(STORE_NAME, 'readwrite').objectStore(STORE_NAME).put(keystore, BSC_VAULT_KEY);
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error ?? new Error('Could not save the encrypted wallet.'));
    });
  } finally {
    db.close();
  }
}

export async function getStoredWalletSummary(): Promise<StoredWalletSummary | null> {
  const json = await readKeystore();
  if (!json) return null;
  try {
    const parsed = JSON.parse(json) as { address?: unknown; timestamp?: unknown };
    const address = typeof parsed.address === 'string' ? `0x${parsed.address.replace(/^0x/i, '')}` : '';
    if (!isAddress(address)) return null;
    const createdAt = typeof parsed.timestamp === 'string' ? parsed.timestamp : new Date().toISOString();
    return { address, createdAt };
  } catch {
    return null;
  }
}

export function createWalletDraft() {
  const wallet = Wallet.createRandom();
  const phrase = wallet.mnemonic?.phrase;
  if (!phrase) throw new Error('A secure recovery phrase could not be generated on this device.');
  return { wallet, phrase, address: wallet.address };
}

export function importWalletDraft(secret: string) {
  const normalized = secret.trim();
  if (!normalized) throw new Error('Enter a recovery phrase or private key.');

  if (/^(0x)?[0-9a-fA-F]{64}$/.test(normalized)) {
    const privateKey = normalized.startsWith('0x') ? normalized : `0x${normalized}`;
    const wallet = new Wallet(privateKey);
    return { wallet, address: wallet.address };
  }

  const phrase = normalized.toLowerCase().replace(/\s+/g, ' ');
  const wallet = Wallet.fromPhrase(phrase);
  return { wallet, address: wallet.address };
}

export function validateWalletPassword(password: string): string | null {
  if (password.length < 10) return 'Use at least 10 characters for your wallet password.';
  if (password.length > 128) return 'Wallet password is too long.';
  return null;
}

export async function encryptAndSaveWallet(wallet: Wallet, password: string): Promise<StoredWalletSummary> {
  const passwordError = validateWalletPassword(password);
  if (passwordError) throw new Error(passwordError);
  const keystore = await wallet.encrypt(password);
  await writeKeystore(keystore);
  return { address: wallet.address, createdAt: new Date().toISOString() };
}

export function formatOnchainUnits(raw: string, decimals: number, places = 5): string {
  try {
    const value = formatUnits(BigInt(raw), decimals);
    const [whole, fraction = ''] = value.split('.');
    const trimmed = fraction.slice(0, places).replace(/0+$/, '');
    return trimmed ? `${whole}.${trimmed}` : whole;
  } catch {
    return '—';
  }
}

export function shortWalletAddress(address: string): string {
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}


export type BscTransferAsset =
  | { kind: 'native'; symbol: 'BNB'; decimals: 18 }
  | { kind: 'token'; symbol: string; decimals: number; contractAddress: string };

export interface PreparedBscTransfer {
  from: string;
  recipient: string;
  symbol: string;
  kind: 'native' | 'token';
  contractAddress: string | null;
  amount: string;
  amountBaseUnits: string;
  txTo: string;
  txValueWei: string;
  txData: string;
  gasLimit: string;
  gasPriceWei: string;
  estimatedFeeWei: string;
}

export const BSC_PUBLIC_RPC_URL = 'https://bsc-dataseed.bnbchain.org';
const BSC_CHAIN_ID = 56;
const MAX_SEND_GAS_LIMIT = 200_000n;
const MAX_SEND_FEE_WEI = 5_000_000_000_000_000n; // 0.005 BNB safety ceiling.
const BEP20_INTERFACE = new Interface([
  'function transfer(address to, uint256 amount) returns (bool)',
  'function balanceOf(address account) view returns (uint256)',
]);

export async function unlockStoredWallet(password: string) {
  if (!password) throw new Error('Enter your wallet password to approve this transfer.');
  const encrypted = await readKeystore();
  if (!encrypted) throw new Error('No saved wallet was found on this device.');
  let wallet;
  try {
    wallet = await Wallet.fromEncryptedJson(encrypted, password);
  } catch {
    throw new Error('Wallet password is incorrect or the encrypted wallet cannot be opened.');
  }
  const saved = await getStoredWalletSummary();
  if (!saved || wallet.address.toLowerCase() !== saved.address.toLowerCase()) {
    throw new Error('The unlocked wallet does not match the saved wallet address.');
  }
  return wallet;
}

export async function prepareBscTransfer(
  fromAddress: string,
  recipientInput: string,
  amountInput: string,
  asset: BscTransferAsset,
): Promise<PreparedBscTransfer> {
  if (!isAddress(fromAddress)) throw new Error('The saved wallet address is invalid.');
  if (!isAddress(recipientInput.trim())) throw new Error('Enter a valid BNB Smart Chain recipient address.');
  const recipient = getAddress(recipientInput.trim());
  if (recipient.toLowerCase() === fromAddress.toLowerCase()) throw new Error('You cannot send to the same wallet address.');
  if (!amountInput.trim() || !/^\d+(\.\d+)?$/.test(amountInput.trim())) throw new Error('Enter a valid amount greater than zero.');

  let amountBaseUnits: bigint;
  try {
    amountBaseUnits = parseUnits(amountInput.trim(), asset.decimals);
  } catch {
    throw new Error(`Enter an amount with no more than ${asset.decimals} decimal places.`);
  }
  if (amountBaseUnits <= 0n) throw new Error('The transfer amount must be greater than zero.');

  const provider = new JsonRpcProvider(BSC_PUBLIC_RPC_URL, BSC_CHAIN_ID);
  try {
    const network = await provider.getNetwork();
    if (network.chainId !== BigInt(BSC_CHAIN_ID)) throw new Error('The connected RPC is not BNB Smart Chain mainnet.');

    const feeData = await provider.getFeeData();
    const gasPrice = feeData.gasPrice ?? BigInt(await provider.send('eth_gasPrice', []));
    if (gasPrice <= 0n) throw new Error('The network did not return a valid gas price. Please retry.');

    let txTo: string;
    let txValue = 0n;
    let txData = '0x';
    let gasEstimate: bigint;
    if (asset.kind === 'native') {
      txTo = recipient;
      txValue = amountBaseUnits;
      gasEstimate = await provider.estimateGas({ from: fromAddress, to: recipient, value: txValue, data: '0x' });
    } else {
      if (!isAddress(asset.contractAddress) || asset.decimals < 0 || asset.decimals > 36) throw new Error('The selected BEP-20 token is not valid.');
      txTo = asset.contractAddress;
      txData = BEP20_INTERFACE.encodeFunctionData('transfer', [recipient, amountBaseUnits]);
      gasEstimate = await provider.estimateGas({ from: fromAddress, to: txTo, value: 0n, data: txData });
      const balanceHex = await provider.call({ to: txTo, data: BEP20_INTERFACE.encodeFunctionData('balanceOf', [fromAddress]) });
      if (BigInt(balanceHex) < amountBaseUnits) throw new Error(`Insufficient ${asset.symbol} balance for this transfer.`);
    }

    const gasLimit = (gasEstimate * 120n + 99n) / 100n;
    if (gasLimit > MAX_SEND_GAS_LIMIT) throw new Error('This token requires too much gas for the wallet safety limit.');
    const estimatedFee = gasLimit * gasPrice;
    if (estimatedFee > MAX_SEND_FEE_WEI) throw new Error('The network fee is above the 0.005 BNB safety ceiling. Refresh the estimate later.');

    const nativeBalance = await provider.getBalance(fromAddress);
    const requiredNative = estimatedFee + (asset.kind === 'native' ? amountBaseUnits : 0n);
    if (nativeBalance < requiredNative) {
      if (asset.kind === 'native') throw new Error('Insufficient BNB for the transfer amount and network gas fee.');
      throw new Error('Insufficient BNB for network gas. Add a small BNB balance before sending this token.');
    }

    return {
      from: fromAddress,
      recipient,
      symbol: asset.symbol,
      kind: asset.kind,
      contractAddress: asset.kind === 'token' ? asset.contractAddress : null,
      amount: amountInput.trim(),
      amountBaseUnits: amountBaseUnits.toString(),
      txTo,
      txValueWei: txValue.toString(),
      txData,
      gasLimit: gasLimit.toString(),
      gasPriceWei: gasPrice.toString(),
      estimatedFeeWei: estimatedFee.toString(),
    };
  } finally {
    provider.destroy();
  }
}

export async function signPreparedBscTransfer(prepared: PreparedBscTransfer, password: string): Promise<string> {
  const wallet = await unlockStoredWallet(password);
  if (wallet.address.toLowerCase() !== prepared.from.toLowerCase()) throw new Error('The selected wallet changed. Refresh the wallet and try again.');
  const provider = new JsonRpcProvider(BSC_PUBLIC_RPC_URL, BSC_CHAIN_ID);
  try {
    const network = await provider.getNetwork();
    if (network.chainId !== BigInt(BSC_CHAIN_ID)) throw new Error('Wrong blockchain network. Transaction was not signed.');
    const nonce = await provider.getTransactionCount(wallet.address, 'pending');
    const rawTransaction = await wallet.signTransaction({
      chainId: BSC_CHAIN_ID,
      type: 0,
      nonce,
      to: prepared.txTo,
      value: BigInt(prepared.txValueWei),
      data: prepared.txData,
      gasLimit: BigInt(prepared.gasLimit),
      gasPrice: BigInt(prepared.gasPriceWei),
    });
    return rawTransaction;
  } finally {
    provider.destroy();
  }
}
