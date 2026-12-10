import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle, ArrowDownLeft, ArrowUpRight, CheckCircle2, Copy, ExternalLink, Eye, EyeOff,
  KeyRound, LockKeyhole, Plus, RefreshCw, ShieldCheck, Trash2, Wallet,
  X, FileText, Download, Share2, ChevronRight, ArrowLeft, Clock3, CircleAlert,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  createWalletDraft, encryptAndSaveWallet, formatOnchainUnits, getStoredWalletSummary,
  importWalletDraft, prepareBscTransfer, signPreparedBscTransfer, shortWalletAddress, validateWalletPassword,
  type BscTransferAsset, type OnchainBalances, type PreparedBscTransfer, type StoredWalletSummary,
} from '../services/onchainWalletService';
import {
  addCustomWalletToken, broadcastWalletTransaction, getOnchainBalances, getWalletMarketData, loadCustomWalletTokens,
  loadWalletTransactionHistory, loadWalletTransactionReceipt, removeCustomWalletToken, type CustomWalletToken, type WalletMarketDataResult, type WalletTokenQuota, type WalletTransactionRecord, type WalletTransactionReceipt,
} from '../services/walletCustomTokenService';
import { TokenLogo } from './TokenLogo';

const BSC_CHAIN_ID = 56;
const WBNB_ADDRESS = '0xbb4cdb9cbd36b01bd1cbaebf2de08d9173bc095c';
const DEFAULT_TOKEN_ADDRESSES = [
  { symbol: 'USDT', address: '0x55d398326f99059fF775485246999027B3197955', tint: 'text-success', caption: 'Tether USD' },
  { symbol: 'USDC', address: '0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d', tint: 'text-blue-300', caption: 'USD Coin' },
  { symbol: 'PAXI', address: '0xc3997657c29fe0bcdea93016be778b8cf8ab3669', tint: 'text-violet-300', caption: 'PAXI Token' },
] as const;

type Flow = 'choose' | 'create' | 'import';
type WalletAction = 'send' | 'receive' | null;
type WalletDraft = { wallet: ReturnType<typeof createWalletDraft>['wallet']; phrase?: string; address: string };

function challengePositions(): [number, number] {
  const values = new Uint32Array(2);
  crypto.getRandomValues(values);
  const first = values[0] % 12;
  let second = values[1] % 12;
  while (second === first) second = (second + 1) % 12;
  return [Math.min(first, second), Math.max(first, second)];
}

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-[100] flex items-end justify-center bg-black/80 p-0 backdrop-blur-sm sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label={title}>
      <div className="max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-[1.6rem] border border-white/10 bg-[#11121b] p-5 shadow-2xl sm:rounded-[1.6rem]">
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="text-lg font-bold text-paper">{title}</h2>
          <button type="button" onClick={onClose} className="rounded-full p-2 text-mist hover:bg-white/10 hover:text-paper" aria-label="Close">
            <X size={18} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

function formatQuotaText(quota: WalletTokenQuota | null): string {
  if (!quota) return 'Loading Free-tier allowance…';
  if (quota.tier === 'vip') return 'VIP · custom token additions are not charged to the Free allowance.';
  if (quota.remainingToday === 0 || quota.globalRemainingToday === 0) return 'Today’s Free allowance is fully used. It resets at 00:00 UTC.';
  return `${quota.remainingToday ?? 0} of ${quota.perUserDailyLimit ?? 0} personal token additions left today · ${quota.globalRemainingToday ?? 0} shared Free token additions remain platform-wide.`;
}

function formatUsd(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value) || value < 0) return 'Price unavailable';
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumSignificantDigits: value > 0 && value < 0.01 ? 5 : 7 }).format(value);
}

function holdingUsd(raw: string, decimals: number, price: string | null | undefined): number | null {
  if (!price) return null;
  const amount = Number(formatOnchainUnits(raw, decimals, 8));
  const quote = Number(price);
  if (!Number.isFinite(amount) || !Number.isFinite(quote) || quote <= 0) return null;
  const value = amount * quote;
  return Number.isFinite(value) ? value : null;
}

function formatAge(timestamp?: string | null): string {
  if (!timestamp) return 'Not yet updated';
  const age = Math.max(0, Date.now() - new Date(timestamp).getTime());
  if (age < 60_000) return 'Updated just now';
  if (age < 3_600_000) return `Updated ${Math.floor(age / 60_000)}m ago`;
  if (age < 86_400_000) return `Updated ${Math.floor(age / 3_600_000)}h ago`;
  return `Updated ${Math.floor(age / 86_400_000)}d ago`;
}

export const OnchainWalletPanel: React.FC = () => {
  const [walletSummary, setWalletSummary] = useState<StoredWalletSummary | null>(null);
  const [walletLoading, setWalletLoading] = useState(true);
  const [flow, setFlow] = useState<Flow | null>(null);
  const [draft, setDraft] = useState<WalletDraft | null>(null);
  const [challenge, setChallenge] = useState<[number, number] | null>(null);
  const [challengeAnswers, setChallengeAnswers] = useState(['', '']);
  const [secretInput, setSecretInput] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showSecret, setShowSecret] = useState(false);
  const [busy, setBusy] = useState(false);
  const [panelError, setPanelError] = useState<string | null>(null);
  const [customTokens, setCustomTokens] = useState<CustomWalletToken[]>([]);
  const [quota, setQuota] = useState<WalletTokenQuota | null>(null);
  const [balances, setBalances] = useState<OnchainBalances | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [marketData, setMarketData] = useState<WalletMarketDataResult | null>(null);
  const [marketRefreshing, setMarketRefreshing] = useState(false);
  const [marketNotice, setMarketNotice] = useState<string | null>(null);
  const [showAddToken, setShowAddToken] = useState(false);
  const [tokenAddress, setTokenAddress] = useState('');
  const [removingAddress, setRemovingAddress] = useState<string | null>(null);
  const [walletAction, setWalletAction] = useState<WalletAction>(null);
  const [transferAssetKey, setTransferAssetKey] = useState('BNB');
  const [transferRecipient, setTransferRecipient] = useState('');
  const [transferAmount, setTransferAmount] = useState('');
  const [transferPassword, setTransferPassword] = useState('');
  const [preparedTransfer, setPreparedTransfer] = useState<PreparedBscTransfer | null>(null);
  const [transferStage, setTransferStage] = useState<'edit' | 'review' | 'sent'>('edit');
  const [transferBusy, setTransferBusy] = useState(false);
  const [transferHash, setTransferHash] = useState<string | null>(null);
  const [transactionHistory, setTransactionHistory] = useState<WalletTransactionRecord[]>([]);
  const [incomingActivityAvailable, setIncomingActivityAvailable] = useState(false);
  const [historyNotice, setHistoryNotice] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [selectedTransaction, setSelectedTransaction] = useState<WalletTransactionRecord | null>(null);
  const [receiptDetails, setReceiptDetails] = useState<WalletTransactionReceipt | null>(null);
  const [receiptLoading, setReceiptLoading] = useState(false);
  const [receiptError, setReceiptError] = useState<string | null>(null);

  const closeFlow = useCallback(() => {
    setFlow(null);
    setDraft(null);
    setChallenge(null);
    setChallengeAnswers(['', '']);
    setSecretInput('');
    setPassword('');
    setConfirmPassword('');
    setShowSecret(false);
    setPanelError(null);
  }, []);

  const refreshTokens = useCallback(async () => {
    try {
      const response = await loadCustomWalletTokens();
      setCustomTokens(response.tokens);
      setQuota(response.quota);
    } catch (error) {
      setPanelError(error instanceof Error ? error.message : 'Custom-token service is unavailable.');
    }
  }, []);

  const refreshBalances = useCallback(async () => {
    if (!walletSummary?.address) return;
    setRefreshing(true);
    setPanelError(null);
    try {
      const tokenAddresses = [
        ...DEFAULT_TOKEN_ADDRESSES.map(token => token.address),
        ...customTokens.map(token => token.address),
      ];
      const result = await getOnchainBalances(walletSummary.address, tokenAddresses);
      setBalances(result);
    } catch (error) {
      setPanelError(error instanceof Error ? error.message : 'Balances could not be refreshed.');
    } finally {
      setRefreshing(false);
    }
  }, [customTokens, walletSummary?.address]);

  const refreshMarketData = useCallback(async () => {
    if (!walletSummary?.address) return;
    setMarketRefreshing(true);
    try {
      const addresses = [WBNB_ADDRESS, ...DEFAULT_TOKEN_ADDRESSES.map(token => token.address), ...customTokens.map(token => token.address)];
      const response = await getWalletMarketData(addresses);
      setMarketData(response);
      setMarketNotice(response.refreshErrors.length ? response.refreshErrors.join(' ') : null);
    } catch (error) {
      setMarketNotice(error instanceof Error ? error.message : 'Market data is temporarily unavailable.');
    } finally {
      setMarketRefreshing(false);
    }
  }, [customTokens, walletSummary?.address]);

  useEffect(() => {
    let active = true;
    void getStoredWalletSummary()
      .then(saved => { if (active) setWalletSummary(saved); })
      .catch(error => { if (active) setPanelError(error instanceof Error ? error.message : 'Saved wallet could not be loaded.'); })
      .finally(() => { if (active) setWalletLoading(false); });
    void loadCustomWalletTokens()
      .then(tokenResponse => {
        if (!active) return;
        setCustomTokens(tokenResponse.tokens);
        setQuota(tokenResponse.quota);
      })
      .catch(error => {
        if (active) setPanelError(error instanceof Error ? error.message : 'Custom-token service is unavailable.');
      });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (walletSummary?.address) void refreshBalances();
  }, [walletSummary?.address, customTokens, refreshBalances]);

  useEffect(() => {
    if (walletSummary?.address) void refreshMarketData();
  }, [walletSummary?.address, customTokens, refreshMarketData]);

  const refreshTransactionHistory = useCallback(async () => {
    if (!walletSummary?.address) return;
    setHistoryLoading(true);
    setHistoryNotice(null);
    try {
      const response = await loadWalletTransactionHistory(walletSummary.address);
      setTransactionHistory(response.transactions);
      setIncomingActivityAvailable(response.incomingActivityAvailable);
      if (response.explorerError) setHistoryNotice(response.explorerError);
    } catch (error) {
      setHistoryNotice(error instanceof Error ? error.message : 'Transaction history could not be refreshed.');
    } finally {
      setHistoryLoading(false);
    }
  }, [walletSummary?.address]);

  useEffect(() => {
    if (!walletSummary?.address) return;
    void refreshTransactionHistory();
  }, [walletSummary?.address, refreshTransactionHistory]);

  const openCreate = () => {
    try {
      const generated = createWalletDraft();
      setDraft(generated);
      setChallenge(challengePositions());
      setFlow('create');
      setPanelError(null);
    } catch (error) {
      setPanelError(error instanceof Error ? error.message : 'Wallet creation is unavailable on this device.');
    }
  };

  const completeWalletSave = async (wallet: WalletDraft['wallet'], address: string) => {
    const passwordError = validateWalletPassword(password);
    if (passwordError) throw new Error(passwordError);
    if (password !== confirmPassword) throw new Error('Your password entries do not match.');
    setBusy(true);
    try {
      const summary = await encryptAndSaveWallet(wallet, password);
      setWalletSummary(summary);
      setBalances(null);
      setMarketData(null);
      closeFlow();
      toast.success('Your BSC wallet is encrypted and saved on this device.');
      return address;
    } finally {
      setBusy(false);
    }
  };

  const confirmNewWallet = async () => {
    if (!draft?.phrase || !challenge) return;
    const words = draft.phrase.split(' ');
    const correct = challenge.every((position, index) => challengeAnswers[index].trim().toLowerCase() === words[position]);
    if (!correct) {
      setPanelError('The recovery phrase confirmation does not match. Check both requested words.');
      return;
    }
    setPanelError(null);
    try {
      await completeWalletSave(draft.wallet, draft.address);
    } catch (error) {
      setPanelError(error instanceof Error ? error.message : 'Wallet could not be saved.');
    }
  };

  const importWallet = async () => {
    setPanelError(null);
    if (secretInput.trim().length > 1200) {
      setPanelError('The recovery phrase or private key is too long.');
      return;
    }
    setBusy(true);
    try {
      const imported = importWalletDraft(secretInput);
      await completeWalletSave(imported.wallet, imported.address);
    } catch (error) {
      setPanelError(error instanceof Error ? error.message : 'Wallet import failed. Check the recovery phrase or private key.');
    } finally {
      setBusy(false);
    }
  };

  const copyAddress = async () => {
    if (!walletSummary?.address) return;
    try {
      await navigator.clipboard.writeText(walletSummary.address);
      toast.success('Wallet address copied.');
    } catch {
      toast.error('Could not copy the address.');
    }
  };

  const addToken = async () => {
    setBusy(true);
    setPanelError(null);
    try {
      const result = await addCustomWalletToken(tokenAddress.trim());
      setQuota(result.quota);
      setCustomTokens(current => result.alreadyAdded || current.some(token => token.address.toLowerCase() === result.token.address.toLowerCase()) ? current : [...current, result.token]);
      setTokenAddress('');
      setShowAddToken(false);
      toast.success(result.alreadyAdded ? 'This token is already in your list.' : `${result.token.symbol} added to your wallet.`);
      await refreshTokens();
    } catch (error) {
      setPanelError(error instanceof Error ? error.message : 'The token could not be added.');
      await refreshTokens();
    } finally {
      setBusy(false);
    }
  };

  const removeToken = async (address: string) => {
    setRemovingAddress(address);
    try {
      await removeCustomWalletToken(address);
      setCustomTokens(current => current.filter(token => token.address.toLowerCase() !== address.toLowerCase()));
      toast.success('Custom token removed from this wallet list.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Token could not be removed.');
    } finally {
      setRemovingAddress(null);
    }
  };

  const closeWalletAction = () => {
    setWalletAction(null);
    setTransferRecipient('');
    setTransferAmount('');
    setTransferPassword('');
    setPreparedTransfer(null);
    setTransferStage('edit');
    setTransferBusy(false);
    setTransferHash(null);
  };

  const openSend = () => {
    setWalletAction('send');
    setTransferAssetKey('BNB');
    setTransferRecipient('');
    setTransferAmount('');
    setTransferPassword('');
    setPreparedTransfer(null);
    setTransferStage('edit');
    setTransferHash(null);
    setPanelError(null);
  };

  const reviewTransfer = async () => {
    if (!walletSummary?.address) return;
    setTransferBusy(true);
    setPanelError(null);
    try {
      let asset: BscTransferAsset;
      if (transferAssetKey === 'BNB') {
        asset = { kind: 'native', symbol: 'BNB', decimals: 18 };
      } else {
        const token = renderedTokens.find(item => item.address.toLowerCase() === transferAssetKey.toLowerCase());
        const metadata = balances?.tokens.find(item => item.address.toLowerCase() === transferAssetKey.toLowerCase());
        const decimals = metadata?.decimals ?? (token?.isCustom ? customTokens.find(item => item.address.toLowerCase() === transferAssetKey.toLowerCase())?.decimals : 18);
        if (!token || metadata?.error || typeof decimals !== 'number') throw new Error('Token details are not ready. Refresh your balances and try again.');
        asset = { kind: 'token', symbol: token.symbol, decimals, contractAddress: token.address };
      }
      const preview = await prepareBscTransfer(walletSummary.address, transferRecipient, transferAmount, asset);
      setPreparedTransfer(preview);
      setTransferStage('review');
    } catch (error) {
      setPanelError(error instanceof Error ? error.message : 'Transfer could not be prepared.');
    } finally {
      setTransferBusy(false);
    }
  };

  const confirmTransfer = async () => {
    if (!preparedTransfer) return;
    setTransferBusy(true);
    setPanelError(null);
    try {
      const signedTransaction = await signPreparedBscTransfer(preparedTransfer, transferPassword);
      const result = await broadcastWalletTransaction(signedTransaction);
      setTransferHash(result.transactionHash);
      setTransferPassword('');
      setTransferStage('sent');
      toast.success('Transaction submitted to BNB Smart Chain.');
      await Promise.all([
        refreshBalances(),
        refreshTransactionHistory(),
      ]);
    } catch (error) {
      setPanelError(error instanceof Error ? error.message : 'The transaction could not be submitted.');
    } finally {
      setTransferBusy(false);
    }
  };

  const openTransactionReceipt = async (item: WalletTransactionRecord) => {
    setSelectedTransaction(item);
    setReceiptDetails(null);
    setReceiptError(null);
    setReceiptLoading(true);
    setHistoryOpen(true);
    try {
      const result = await loadWalletTransactionReceipt(item.transaction_hash);
      setReceiptDetails(result);
      setTransactionHistory(current => current.map(record => record.transaction_hash.toLowerCase() === item.transaction_hash.toLowerCase()
        ? { ...record, receipt_status: result.status, block_number: result.blockNumber === null ? record.block_number : String(result.blockNumber) }
        : record));
    } catch (error) {
      setReceiptError(error instanceof Error ? error.message : 'The on-chain receipt could not be loaded.');
    } finally {
      setReceiptLoading(false);
    }
  };

  const selectedDecimals = selectedTransaction
    ? (selectedTransaction.decimals ?? (selectedTransaction.asset_type === 'native' ? 18 : (balances?.tokens.find(value => value.address.toLowerCase() === (selectedTransaction.asset_contract ?? '').toLowerCase())?.decimals ?? customTokens.find(value => value.address.toLowerCase() === (selectedTransaction.asset_contract ?? '').toLowerCase())?.decimals ?? 18)))
    : 18;
  const selectedSymbol = selectedTransaction
    ? (selectedTransaction.symbol ?? (selectedTransaction.asset_type === 'native' ? 'BNB' : (DEFAULT_TOKEN_ADDRESSES.find(token => token.address.toLowerCase() === (selectedTransaction.asset_contract ?? '').toLowerCase())?.symbol ?? customTokens.find(token => token.address.toLowerCase() === (selectedTransaction.asset_contract ?? '').toLowerCase())?.symbol ?? 'BEP-20')))
    : 'BNB';
  const receiptSummaryText = selectedTransaction && receiptDetails ? [
    'PAXI WALLET TRANSACTION RECEIPT',
    'Network: BNB Smart Chain (BSC), Chain ID 56',
    `Status: ${receiptDetails.status.toUpperCase()}`,
    `Direction: ${selectedTransaction.direction === 'received' ? 'Received' : 'Sent'}`,
    `Asset: ${selectedSymbol}`,
    ...(selectedTransaction.asset_contract ? [`Token contract: ${selectedTransaction.asset_contract}`] : []),
    `Amount: ${formatOnchainUnits(selectedTransaction.amount_base_units, selectedDecimals, 8)} ${selectedSymbol}`,
    `From: ${selectedTransaction.from_address ?? receiptDetails.fromAddress ?? selectedTransaction.wallet_address}`,
    `To: ${selectedTransaction.recipient_address || receiptDetails.toAddress}`,
    `Transaction hash: ${receiptDetails.transactionHash}`,
    `Block: ${receiptDetails.blockNumber ?? 'Pending'}`,
    `Confirmations: ${receiptDetails.confirmations}`,
    `Gas used: ${receiptDetails.gasUsed ?? 'Not available yet'}`,
    `Gas price: ${receiptDetails.effectiveGasPriceWei ? `${formatOnchainUnits(receiptDetails.effectiveGasPriceWei, 9, 4)} Gwei` : 'Not available yet'}`,
    `Network fee: ${receiptDetails.actualFeeWei ? `${formatOnchainUnits(receiptDetails.actualFeeWei, 18, 9)} BNB` : 'Not available yet'}`,
    `Date: ${receiptDetails.timestamp ? new Date(receiptDetails.timestamp).toLocaleString() : 'Awaiting block confirmation'}`,
    `Explorer: ${receiptDetails.explorerUrl}`,
  ].join('\n') : '';

  const copyReceipt = async () => {
    if (!receiptSummaryText) return;
    try { await navigator.clipboard.writeText(receiptSummaryText); toast.success('Receipt details copied.'); }
    catch { toast.error('Could not copy the receipt.'); }
  };

  const downloadReceipt = () => {
    if (!receiptSummaryText) return;
    const htmlEntities: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
    const escapeHtml = (value: string) => value.replace(/[&<>"']/g, char => htmlEntities[char] ?? char);
    const lines = receiptSummaryText.split('\n');
    const receiptStatusStyle = receiptDetails?.status === 'confirmed' ? 'background:#e9f8ef;color:#126337' : receiptDetails?.status === 'failed' ? 'background:#fff0f0;color:#b42318' : 'background:#fff7df;color:#8a5a00';
    const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>PAXI Transaction Receipt</title><style>body{font-family:Arial,sans-serif;background:#f4f6fb;color:#111827;padding:24px}.receipt{max-width:680px;margin:0 auto;background:white;border:1px solid #dbe2ef;border-radius:18px;padding:28px}.brand{font-size:12px;letter-spacing:3px;color:#52607a;font-weight:700}.status{display:inline-block;margin:14px 0;padding:8px 12px;border-radius:999px;font-weight:700;font-size:12px}.row{padding:12px 0;border-top:1px solid #e6eaf1;overflow-wrap:anywhere}.label{font-size:11px;color:#64748b;text-transform:uppercase;letter-spacing:1px}.value{margin-top:5px;font-size:13px;font-weight:600}.note{margin-top:22px;color:#64748b;font-size:11px;line-height:1.6}a{color:#2457cb}</style></head><body><main class="receipt"><div class="brand">PAXI · WALLET</div><h1>Transaction receipt</h1><div class="status" style="${receiptStatusStyle}">${escapeHtml(receiptDetails?.status.toUpperCase() ?? 'STATUS')}</div>${lines.slice(1).map(line => { const split = line.indexOf(':'); return `<div class="row"><div class="label">${escapeHtml(split >= 0 ? line.slice(0, split) : 'Details')}</div><div class="value">${escapeHtml(split >= 0 ? line.slice(split + 1).trim() : line)}</div></div>`; }).join('')}<p class="note">This receipt summarises public blockchain data returned for the transaction hash. Verify the transaction independently using the BscScan link above. PAXI does not guarantee a transfer until the chain reports a successful receipt.</p><p><a href="${escapeHtml(receiptDetails?.explorerUrl ?? 'https://bscscan.com')}">Open verified explorer record</a></p></main></body></html>`;
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const href = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = href;
    link.download = `paxi-transaction-receipt-${selectedTransaction?.transaction_hash.slice(2, 10) ?? 'record'}.html`;
    document.body.appendChild(link); link.click(); link.remove(); window.setTimeout(() => URL.revokeObjectURL(href), 1500);
    toast.success('Receipt file downloaded. Open it and print or save as PDF.');
  };

  const shareReceipt = async () => {
    if (!receiptSummaryText) return;
    try {
      if (navigator.share) await navigator.share({ title: 'PAXI Wallet Transaction Receipt', text: receiptSummaryText, url: receiptDetails?.explorerUrl });
      else await copyReceipt();
    } catch (error) {
      if (!(error instanceof Error && error.name === 'AbortError')) toast.error('Receipt sharing was not completed.');
    }
  };

  const receiveQrUrl = walletSummary?.address
    ? `https://api.qrserver.com/v1/create-qr-code/?size=240x240&margin=2&data=${encodeURIComponent(walletSummary.address)}`
    : '';

  const tokenBalanceByAddress = useMemo(() => new Map((balances?.tokens ?? []).map(token => [token.address.toLowerCase(), token])), [balances]);
  const marketByAddress = useMemo(() => new Map((marketData?.assets ?? []).map(asset => [asset.address.toLowerCase(), asset])), [marketData]);
  const bnbBalance = balances ? formatOnchainUnits(balances.nativeBalanceWei, 18, 6) : '—';
  const bnbMarket = marketByAddress.get(WBNB_ADDRESS);
  const bnbHoldingUsd = balances && bnbMarket?.priceStatus === 'available' ? holdingUsd(balances.nativeBalanceWei, 18, bnbMarket.priceUsd) : null;
  const marketPriceTimestamp = marketData?.assets.filter(asset => asset.priceUpdatedAt && asset.priceUsd && (asset.priceStatus === 'available' || asset.priceStatus === 'low_liquidity')).map(asset => asset.priceUpdatedAt as string).sort()[0] ?? null;
  const pricedPortfolioValue = useMemo(() => {
    if (!balances) return null;
    const values: number[] = [];
    const native = holdingUsd(balances.nativeBalanceWei, 18, marketByAddress.get(WBNB_ADDRESS)?.priceUsd);
    if (native !== null) values.push(native);
    for (const token of balances.tokens) {
      const market = marketByAddress.get(token.address.toLowerCase());
      const amount = market?.priceStatus === 'available' ? holdingUsd(token.rawBalance, token.decimals, market.priceUsd) : null;
      if (amount !== null) values.push(amount);
    }
    return values.length ? values.reduce((sum, value) => sum + value, 0) : null;
  }, [balances, marketByAddress]);
  const renderedTokens = [
    ...DEFAULT_TOKEN_ADDRESSES.map(token => ({ ...token, isCustom: false, id: token.address })),
    ...customTokens.map(token => ({ ...token, tint: 'text-paper', caption: 'Custom BEP-20', isCustom: true, id: token.id })),
  ];
  const selectedTransferToken = renderedTokens.find(token => token.address.toLowerCase() === transferAssetKey.toLowerCase());

  return (
    <section className="overflow-hidden rounded-[1.5rem] border border-amber-200/15 bg-[radial-gradient(circle_at_92%_0%,rgba(196,151,74,0.13),transparent_38%),linear-gradient(145deg,#151515,#0b0b0c)] shadow-[0_24px_60px_rgba(0,0,0,0.36)]">
      <div className="flex items-start justify-between gap-3 border-b border-white/[0.07] px-4 py-4 sm:px-5">
        <div className="flex min-w-0 items-center gap-3">
          <TokenLogo symbol="PAXI" size={44} className="border-amber-200/20 shadow-lg shadow-amber-500/10" />
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-[0.17em] text-amber-200/75">PAXI self-custody</p>
            <h2 className="mt-0.5 text-base font-bold text-paper">Your on-chain wallet</h2>
            <p className="mt-0.5 text-[11px] text-mist">On-chain assets · Chain ID {BSC_CHAIN_ID}</p>
          </div>
        </div>
        {walletSummary && <span className="shrink-0 rounded-full border border-success/20 bg-success/10 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.12em] text-success">Wallet ready</span>}
      </div>

      <div className="space-y-4 p-4 sm:p-5">
        {walletLoading ? (
          <div className="animate-pulse space-y-3"><div className="h-12 rounded-xl bg-white/[0.06]" /><div className="h-20 rounded-xl bg-white/[0.06]" /></div>
        ) : !walletSummary ? (
          <div className="space-y-4">
            <div className="rounded-2xl border border-white/[0.07] bg-black/15 p-4">
              <div className="mb-2 flex items-center gap-2 text-success"><ShieldCheck size={17} /><span className="text-xs font-semibold">Your keys stay on your device</span></div>
              <p className="text-xs leading-5 text-mist">Create a new BSC wallet or import an existing one. Your recovery phrase and private key are encrypted locally and are never sent to PAXI servers.</p>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <button type="button" onClick={openCreate} className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-200 to-amber-400 px-4 py-3 text-sm font-bold text-[#17130b] shadow-lg shadow-blue-500/10 transition hover:brightness-105 active:scale-[0.99]"><Plus size={17} /> Create wallet</button>
              <button type="button" onClick={() => { setFlow('import'); setPanelError(null); }} className="flex min-h-12 items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[0.045] px-4 py-3 text-sm font-bold text-paper transition hover:bg-white/[0.08] active:scale-[0.99]"><KeyRound size={17} /> Import wallet</button>
            </div>
          </div>
        ) : (
          <>
            <div className="rounded-2xl border border-blue-300/15 bg-black/20 p-3.5">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-mist">Your BSC address</p>
                  <p className="mt-1 break-all font-mono text-sm font-semibold tracking-wide text-paper">{shortWalletAddress(walletSummary.address)}</p>
                </div>
                <button type="button" onClick={() => void copyAddress()} className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-white/10 bg-white/[0.05] text-mist hover:text-paper" aria-label="Copy wallet address"><Copy size={16} /></button>
              </div>
              <a href={`https://bscscan.com/address/${walletSummary.address}`} target="_blank" rel="noreferrer" className="mt-3 inline-flex items-center gap-1.5 text-[11px] font-semibold text-amber-200 hover:text-white">View on BscScan <ExternalLink size={12} /></a>
            </div>

            <div className="flex items-center justify-between gap-3">
              <div><p className="text-[10px] font-bold uppercase tracking-[0.14em] text-mist">On-chain assets</p><p className="mt-0.5 text-xs text-paper/65">Balances read from BNB Smart Chain</p></div>
              <button type="button" onClick={() => { void refreshBalances(); void refreshMarketData(); }} disabled={refreshing || marketRefreshing} className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-xl border border-amber-200/20 bg-amber-100/[0.06] px-3 py-2 text-[11px] font-semibold text-amber-100 disabled:opacity-50"><RefreshCw size={13} className={refreshing || marketRefreshing ? 'animate-spin' : ''} /> Refresh</button>
            </div>
            <div className="rounded-2xl border border-amber-200/15 bg-gradient-to-br from-amber-200/[0.10] via-white/[0.025] to-transparent p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0"><p className="text-[10px] font-bold uppercase tracking-[0.14em] text-mist">Indicative portfolio value</p><p className="mt-1 text-2xl font-bold tabular-nums tracking-tight text-paper">{pricedPortfolioValue === null ? 'Unavailable' : formatUsd(pricedPortfolioValue)}</p><p className="mt-1 text-[10px] text-mist">Priced assets only · unsupported or illiquid tokens are excluded</p></div>
                <div className="rounded-xl border border-amber-200/15 bg-amber-100/[0.07] p-2 text-amber-100"><Wallet size={19}/></div>
              </div>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.07] pt-2.5"><span className="text-[10px] text-mist">{marketData ? formatAge(marketPriceTimestamp) : marketRefreshing ? 'Fetching market data…' : 'Market prices not loaded'}</span><span className="text-[10px] font-semibold text-amber-100">{marketData?.cacheSource === 'stale-cache' || marketData?.assets.some(asset => asset.priceUpdatedAt && asset.priceStale) ? 'Cached quote' : 'Indicative BSC quotes'}</span></div>
              {marketNotice && <p className="mt-2 text-[10px] leading-4 text-warning">{marketNotice}</p>}
            </div>
            <div className="grid grid-cols-4 gap-2">
              <button type="button" onClick={openSend} className="flex min-w-0 flex-col items-center justify-center gap-1.5 rounded-xl border border-amber-200/20 bg-amber-100/[0.055] px-1.5 py-3 text-center transition hover:bg-blue-400/[0.14]">
                <ArrowUpRight size={19} className="text-amber-200" /><span className="text-[10px] font-semibold leading-tight text-paper">Send</span><span className="text-[9px] font-bold uppercase tracking-wide text-success">Available</span>
              </button>
              <button type="button" onClick={() => setWalletAction('receive')} className="flex min-w-0 flex-col items-center justify-center gap-1.5 rounded-xl border border-amber-200/20 bg-amber-100/[0.055] px-1.5 py-3 text-center transition hover:bg-blue-400/[0.14]">
                <ArrowDownLeft size={19} className="text-amber-200" /><span className="text-[10px] font-semibold leading-tight text-paper">Receive</span><span className="text-[9px] font-bold uppercase tracking-wide text-success">Available</span>
              </button>
              <div aria-label="Swap coming soon" className="flex min-w-0 flex-col items-center justify-center gap-1.5 rounded-xl border border-white/[0.07] bg-white/[0.025] px-1.5 py-3 text-center opacity-75">
                <span className="text-lg text-amber-200">⇄</span><span className="text-[10px] font-semibold leading-tight text-paper">Swap</span><span className="text-[9px] font-bold uppercase tracking-wide text-gold/90">Coming soon</span>
              </div>
              <button type="button" onClick={() => { setSelectedTransaction(null); setReceiptDetails(null); setHistoryOpen(true); void refreshTransactionHistory(); }} className="flex min-w-0 flex-col items-center justify-center gap-1.5 rounded-xl border border-white/[0.07] bg-white/[0.025] px-1.5 py-3 text-center transition hover:bg-white/[0.06]">
                <Clock3 size={19} className="text-amber-200" /><span className="text-[10px] font-semibold leading-tight text-paper">History</span><span className="text-[9px] font-bold uppercase tracking-wide text-success">{transactionHistory.length} records</span>
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-xl border border-amber-200/15 bg-amber-100/[0.045] p-3">
                <div className="flex items-center gap-2"><TokenLogo symbol="BNB" address={WBNB_ADDRESS} logoUrl={bnbMarket?.logoUrl} size={30}/><span className="text-xs font-semibold text-paper">BNB</span></div>
                <p className="mt-3 truncate text-lg font-bold tabular-nums text-paper">{bnbBalance}</p>
                <p className="mt-1 truncate text-[10px] text-mist">{bnbHoldingUsd === null ? 'USD price unavailable' : formatUsd(bnbHoldingUsd)}</p>
                <p className="mt-0.5 text-[10px] text-mist">Network gas asset · {bnbMarket?.priceStatus === 'available' && bnbMarket.priceUsd ? formatUsd(Number(bnbMarket.priceUsd)) : 'No verified quote'}</p>
              </div>
              {renderedTokens.map(token => {
                const result = tokenBalanceByAddress.get(token.address.toLowerCase());
                const market = marketByAddress.get(token.address.toLowerCase());
                const value = result?.error ? 'Unavailable' : result ? formatOnchainUnits(result.rawBalance, result.decimals, 5) : (refreshing || !balances ? '—' : 'Unavailable');
                const fiatValue = result && market?.priceStatus === 'available' ? holdingUsd(result.rawBalance, result.decimals, market.priceUsd) : null;
                return <div key={token.id} className="min-w-0 rounded-xl border border-white/[0.075] bg-white/[0.025] p-3">
                  <div className="flex min-w-0 items-center gap-2"><TokenLogo symbol={token.symbol} address={token.address} logoUrl={market?.logoUrl} size={30}/><div className="min-w-0"><p className="truncate text-xs font-semibold text-paper">{token.symbol}</p><p className="truncate text-[10px] text-mist">{token.caption}</p></div></div>
                  <p className="mt-3 truncate text-lg font-bold tabular-nums text-paper">{value}</p>
                  <p className="mt-1 truncate text-[10px] text-mist">{fiatValue === null ? (market?.priceStatus === 'low_liquidity' ? 'Low-liquidity quote' : 'USD price unavailable') : formatUsd(fiatValue)}</p>
                  {market?.priceChange24h !== null && market?.priceChange24h !== undefined && <p className={`mt-0.5 text-[10px] font-semibold ${market.priceChange24h >= 0 ? 'text-success' : 'text-danger'}`}>{market.priceChange24h >= 0 ? '+' : ''}{market.priceChange24h.toFixed(2)}% · 24h</p>}
                  {market?.priceStatus === 'low_liquidity' && <p className="mt-1 text-[10px] leading-4 text-warning">Thin market · {market.priceUsd ? formatUsd(Number(market.priceUsd)) : 'quote unavailable'} · excluded from total</p>}
                  {token.isCustom && <button type="button" onClick={() => void removeToken(token.address)} disabled={removingAddress === token.address} className="mt-2 inline-flex min-h-8 items-center gap-1 text-[10px] text-danger/80 hover:text-danger disabled:opacity-50"><Trash2 size={11} /> Remove</button>}
                  {result?.error && <p className="mt-1 text-[10px] leading-4 text-warning">Contract read unavailable</p>}
                </div>;
              })}
            </div>
            {balances?.isStale && <p className="rounded-lg border border-warning/15 bg-warning/[0.05] px-3 py-2 text-[10px] leading-4 text-warning">Showing a recent cached balance because the live RPC refresh is limited. Last chain read: {formatAge(balances.fetchedAt)}. Verify the latest balance before sending.</p>}
            {marketData?.assets.some(asset => asset.priceStatus === 'low_liquidity') && <p className="rounded-lg border border-warning/15 bg-warning/[0.05] px-3 py-2 text-[10px] leading-4 text-warning">One or more tokens have thin liquidity. Displayed prices are indicative and may not reflect an executable swap price.</p>}
            <div className="flex flex-col gap-2 rounded-xl border border-white/[0.07] bg-black/15 p-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0"><p className="text-xs font-semibold text-paper">Custom BEP-20 tokens</p><p className="mt-0.5 text-[10px] leading-4 text-mist">{customTokens.length} added · {formatQuotaText(quota)}</p></div>
              <button type="button" onClick={() => { setShowAddToken(true); setPanelError(null); }} className="inline-flex min-h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-amber-200/20 bg-amber-100/[0.06] px-3 py-2 text-xs font-bold text-amber-100 hover:bg-blue-400/15"><Plus size={14} /> Add token</button>
            </div>
            <div className="rounded-xl border border-white/[0.07] bg-black/15 p-3">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0"><p className="text-xs font-semibold text-paper">Transaction activity</p><p className="mt-0.5 text-[10px] text-mist">{incomingActivityAvailable ? 'Incoming and outgoing transfers' : 'PAXI sends and receipts'}</p></div>
                <button type="button" onClick={() => { setSelectedTransaction(null); setReceiptDetails(null); setHistoryOpen(true); void refreshTransactionHistory(); }} className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-lg border border-amber-200/20 bg-amber-100/[0.06] px-2.5 py-1.5 text-[10px] font-bold text-amber-100">Open history <ChevronRight size={13} /></button>
              </div>
              {transactionHistory.length > 0 ? <div className="mt-3 space-y-2">
                {transactionHistory.slice(0, 3).map(item => {
                  const token = item.asset_type === 'token' ? renderedTokens.find(value => value.address.toLowerCase() === (item.asset_contract ?? '').toLowerCase()) : null;
                  const decimals = item.decimals ?? (item.asset_type === 'native' ? 18 : (balances?.tokens.find(value => value.address.toLowerCase() === (item.asset_contract ?? '').toLowerCase())?.decimals ?? customTokens.find(value => value.address.toLowerCase() === (item.asset_contract ?? '').toLowerCase())?.decimals ?? 18));
                  const symbol = item.symbol ?? (item.asset_type === 'native' ? 'BNB' : (token?.symbol ?? 'BEP-20'));
                  const inbound = item.direction === 'received';
                  const logoToken = token?.address ? marketByAddress.get(token.address.toLowerCase()) : null;
                  return <button key={`${item.transaction_hash}:${item.event_index ?? item.asset_contract ?? 'native'}`} type="button" onClick={() => void openTransactionReceipt(item)} className="flex w-full items-center justify-between gap-2 rounded-lg bg-white/[0.025] px-2.5 py-2 text-left hover:bg-white/[0.06]">
                    <div className="flex min-w-0 items-center gap-2"><TokenLogo symbol={symbol} address={token?.address ?? undefined} logoUrl={logoToken?.logoUrl ?? null} size={28}/><div className="min-w-0"><p className="text-[11px] font-semibold text-paper">{inbound ? 'Received' : 'Sent'} {formatOnchainUnits(item.amount_base_units, decimals, 6)} {symbol}</p><p className="mt-0.5 text-[10px] text-mist">{shortWalletAddress(inbound ? (item.from_address ?? item.wallet_address) : item.recipient_address)} · {new Date(item.created_at).toLocaleString()}</p></div></div>
                    <span className="shrink-0 text-[10px] font-semibold text-amber-200">Receipt ↗</span>
                  </button>;
                })}
              </div> : <p className="mt-3 text-[10px] leading-4 text-mist">No on-chain activity found yet. Refresh after sending or receiving assets.</p>}
            </div>
          </>
        )}

        {panelError && <div role="alert" className="flex items-start gap-2 rounded-xl border border-danger/25 bg-danger/10 p-3 text-xs leading-5 text-danger"><AlertTriangle size={15} className="mt-0.5 shrink-0" /><span className="min-w-0 break-words">{panelError}</span></div>}
        <div className="flex items-start gap-2 rounded-xl border border-success/10 bg-success/[0.045] px-3 py-2.5 text-[10px] leading-4 text-mist"><LockKeyhole size={13} className="mt-0.5 shrink-0 text-success" /><p>Your recovery phrase and private key stay on this device. Send signs locally and submits only the signed transaction to the BSC broadcaster. Receive is active. Swap is not active yet. BNB network gas is paid by the sender; PAXI adds no transfer fee.</p></div>
      </div>

      {flow && (
        <Modal title={flow === 'import' ? 'Import an existing wallet' : 'Create your BSC wallet'} onClose={closeFlow}>
          {flow === 'choose' && null}
          {flow === 'create' && draft?.phrase && challenge && (
            <div className="space-y-4">
              <div className="rounded-xl border border-warning/20 bg-warning/[0.07] p-3 text-xs leading-5 text-warning"><AlertTriangle size={15} className="mr-1 inline" /> Write these words down offline in the correct order. Anyone who has them can control the wallet. PAXI support will never ask you to share them.</div>
              <div className="grid grid-cols-3 gap-2">
                {draft.phrase.split(' ').map((word, index) => <div key={`${word}-${index}`} className="flex min-w-0 items-center gap-2 rounded-lg border border-white/[0.07] bg-white/[0.025] px-2.5 py-2"><span className="w-4 shrink-0 text-[10px] text-mist">{index + 1}</span><span className="truncate text-xs font-semibold text-paper">{word}</span></div>)}
              </div>
              <div className="space-y-2"><label className="block text-xs font-semibold text-paper">Confirm your backup</label><p className="text-[11px] text-mist">Enter the words at positions {challenge[0] + 1} and {challenge[1] + 1}.</p><div className="grid grid-cols-2 gap-2">{challenge.map((position, index) => <input key={position} value={challengeAnswers[index]} onChange={event => setChallengeAnswers(current => current.map((value, i) => i === index ? event.target.value : value))} autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder={`Word ${position + 1}`} className="h-11 min-w-0 rounded-xl border border-white/10 bg-black/20 px-3 text-sm text-paper outline-none placeholder:text-mist/60 focus:border-blue-300/50" />)}</div></div>
              <div className="space-y-2"><label className="block text-xs font-semibold text-paper">Create wallet password</label><input type="password" value={password} onChange={event => setPassword(event.target.value)} autoComplete="new-password" placeholder="At least 10 characters" className="h-11 w-full rounded-xl border border-white/10 bg-black/20 px-3 text-sm text-paper outline-none placeholder:text-mist/60 focus:border-blue-300/50" /><input type="password" value={confirmPassword} onChange={event => setConfirmPassword(event.target.value)} autoComplete="new-password" placeholder="Confirm password" className="h-11 w-full rounded-xl border border-white/10 bg-black/20 px-3 text-sm text-paper outline-none placeholder:text-mist/60 focus:border-blue-300/50" /></div>
              <button type="button" onClick={() => void confirmNewWallet()} disabled={busy} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-200 to-amber-400 px-4 py-3 text-sm font-bold text-[#17130b] disabled:opacity-50">{busy ? 'Encrypting wallet…' : <><ShieldCheck size={16} /> Confirm backup and create wallet</>}</button>
            </div>
          )}
          {flow === 'import' && (
            <div className="space-y-4">
              <p className="text-xs leading-5 text-mist">Import with your 12/15/18/21/24-word recovery phrase or a 64-character EVM private key. It is processed locally in this Telegram Mini App.</p>
              <div className="relative"><textarea value={secretInput} onChange={event => setSecretInput(event.target.value)} rows={4} autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="off" style={{ WebkitTextSecurity: showSecret ? "none" : "disc" } as React.CSSProperties} className="w-full resize-none rounded-xl border border-white/10 bg-black/20 p-3 pr-11 text-sm text-paper outline-none placeholder:text-mist/60 focus:border-blue-300/50" placeholder="Recovery phrase or private key" /><button type="button" onClick={() => setShowSecret(value => !value)} className="absolute right-2 top-2 rounded-lg p-2 text-mist hover:text-paper" aria-label={showSecret ? 'Hide recovery phrase' : 'Show recovery phrase'}>{showSecret ? <EyeOff size={16} /> : <Eye size={16} />}</button></div>
              <p className="text-[10px] leading-4 text-warning">Never paste a recovery phrase into chats, support forms, or websites other than the wallet you trust.</p>
              <div className="space-y-2"><label className="block text-xs font-semibold text-paper">Wallet password</label><input type="password" value={password} onChange={event => setPassword(event.target.value)} autoComplete="new-password" placeholder="At least 10 characters" className="h-11 w-full rounded-xl border border-white/10 bg-black/20 px-3 text-sm text-paper outline-none placeholder:text-mist/60 focus:border-blue-300/50" /><input type="password" value={confirmPassword} onChange={event => setConfirmPassword(event.target.value)} autoComplete="new-password" placeholder="Confirm password" className="h-11 w-full rounded-xl border border-white/10 bg-black/20 px-3 text-sm text-paper outline-none placeholder:text-mist/60 focus:border-blue-300/50" /></div>
              <button type="button" onClick={() => void importWallet()} disabled={busy || !secretInput.trim()} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-200 to-amber-400 px-4 py-3 text-sm font-bold text-[#17130b] disabled:opacity-50">{busy ? 'Validating and encrypting…' : <><KeyRound size={16} /> Import and secure wallet</>}</button>
            </div>
          )}
          {panelError && <p role="alert" className="mt-3 rounded-lg border border-danger/20 bg-danger/10 p-2.5 text-xs leading-5 text-danger">{panelError}</p>}
        </Modal>
      )}

      {walletAction === 'receive' && walletSummary && (
        <Modal title="Receive on BNB Smart Chain" onClose={closeWalletAction}>
          <div className="space-y-4 text-center">
            <div className="mx-auto grid h-60 w-60 max-w-full place-items-center rounded-2xl bg-white p-3">
              <img src={receiveQrUrl} alt="QR code containing your public BNB Smart Chain wallet address" className="h-full w-full object-contain" loading="lazy" referrerPolicy="no-referrer" />
            </div>
            <div className="rounded-xl border border-white/10 bg-black/20 p-3 text-left">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-mist">Your public receive address</p>
              <p className="mt-2 break-all font-mono text-xs leading-5 text-paper">{walletSummary.address}</p>
              <button type="button" onClick={() => void copyAddress()} className="mt-3 inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-xl border border-amber-200/20 bg-amber-100/[0.06] px-3 py-2 text-xs font-bold text-amber-100"><Copy size={14} /> Copy receive address</button>
            </div>
            <div className="rounded-xl border border-warning/20 bg-warning/[0.07] p-3 text-left text-[11px] leading-5 text-warning">
              Send only BNB or supported BEP-20 tokens on BNB Smart Chain (BSC, chain ID 56). Do not send assets from Ethereum, TRON, Solana or other networks to this BSC receive address. Receiving does not require gas; the sender pays the network fee.
            </div>
          </div>
        </Modal>
      )}

      {historyOpen && walletSummary && (
        <Modal title={selectedTransaction ? 'Transaction receipt' : 'On-chain transaction history'} onClose={() => { setHistoryOpen(false); setSelectedTransaction(null); setReceiptDetails(null); setReceiptError(null); }}>
          {selectedTransaction ? (
            <div className="space-y-4">
              <button type="button" onClick={() => { setSelectedTransaction(null); setReceiptDetails(null); setReceiptError(null); }} className="inline-flex min-h-9 items-center gap-1.5 text-xs font-semibold text-amber-200"><ArrowLeft size={14} /> Back to history</button>
              {receiptLoading ? <div className="rounded-xl border border-white/10 bg-black/20 p-5 text-center text-xs text-mist"><RefreshCw size={18} className="mx-auto mb-2 animate-spin" />Checking transaction receipt on BNB Smart Chain…</div> : receiptDetails ? <>
                <div className="rounded-xl border border-white/10 bg-black/20 p-4 text-center">
                  <div className={`mx-auto grid h-12 w-12 place-items-center rounded-full ${receiptDetails.status === 'confirmed' ? 'bg-success/10 text-success' : receiptDetails.status === 'failed' ? 'bg-danger/10 text-danger' : 'bg-warning/10 text-warning'}`}>
                    {receiptDetails.status === 'confirmed' ? <CheckCircle2 size={24} /> : receiptDetails.status === 'failed' ? <CircleAlert size={24} /> : <Clock3 size={24} />}
                  </div>
                  <p className="mt-3 text-lg font-bold text-paper">{receiptDetails.status === 'confirmed' ? 'Confirmed' : receiptDetails.status === 'failed' ? 'Failed on-chain' : receiptDetails.status === 'not_found' ? 'Not found yet' : 'Pending confirmation'}</p>
                  <p className="mt-1 text-xs text-mist">{selectedTransaction.direction === 'received' ? 'Incoming' : 'Outgoing'} · {formatOnchainUnits(selectedTransaction.amount_base_units, selectedDecimals, 8)} {selectedSymbol}</p>
                  <p className="mt-1 text-[10px] text-mist">{receiptDetails.confirmations.toLocaleString()} block confirmation(s)</p>
                </div>
                <div className="space-y-2 rounded-xl border border-white/10 bg-black/15 p-3">
                  {[['Network','BNB Smart Chain · Chain ID 56'],['From',selectedTransaction.from_address ?? receiptDetails.fromAddress ?? selectedTransaction.wallet_address],['To',selectedTransaction.recipient_address || receiptDetails.toAddress],['Transaction hash',receiptDetails.transactionHash],['Block',receiptDetails.blockNumber?.toLocaleString() ?? 'Awaiting confirmation'],['Gas used',receiptDetails.gasUsed ?? 'Not available yet'],['Gas price',receiptDetails.effectiveGasPriceWei ? `${formatOnchainUnits(receiptDetails.effectiveGasPriceWei,9,4)} Gwei` : 'Not available yet'],['Token contract',selectedTransaction.asset_contract ?? 'Native BNB'],['Network fee',receiptDetails.actualFeeWei ? `${formatOnchainUnits(receiptDetails.actualFeeWei,18,9)} BNB` : 'Not available yet'],['Date',receiptDetails.timestamp ? new Date(receiptDetails.timestamp).toLocaleString() : 'Awaiting confirmation']].map(([label,value]) => <div key={label} className="border-b border-white/[0.06] pb-2 last:border-0 last:pb-0"><p className="text-[10px] font-semibold uppercase tracking-wide text-mist">{label}</p><p className="mt-1 break-all font-mono text-[10px] leading-5 text-paper">{value}</p></div>)}
                </div>
                <div className="grid grid-cols-2 gap-2"><button type="button" onClick={() => void copyReceipt()} className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.045] px-3 py-2 text-xs font-bold text-paper"><Copy size={14} /> Copy receipt</button><button type="button" onClick={downloadReceipt} className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-amber-200/20 bg-amber-100/[0.06] px-3 py-2 text-xs font-bold text-amber-100"><Download size={14} /> Download receipt</button></div>
                <button type="button" onClick={() => void shareReceipt()} className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[0.045] px-3 py-2 text-xs font-bold text-paper"><Share2 size={14} /> Share receipt</button>
                <button type="button" onClick={() => void openTransactionReceipt(selectedTransaction)} disabled={receiptLoading} className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[0.045] px-3 py-2 text-xs font-bold text-paper disabled:opacity-50"><RefreshCw size={13} className={receiptLoading ? 'animate-spin' : ''} /> Refresh confirmation status</button>
                <a href={receiptDetails.explorerUrl} target="_blank" rel="noreferrer" className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-amber-200/20 bg-amber-100/[0.06] px-3 py-2 text-xs font-bold text-amber-100">Verify on BscScan <ExternalLink size={13} /></a>
              </> : <p role="alert" className="rounded-xl border border-danger/20 bg-danger/10 p-3 text-xs leading-5 text-danger">{receiptError ?? 'Receipt is not available yet.'}</p>}
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2"><div><p className="text-xs font-semibold text-paper">BNB Smart Chain · BSC</p><p className="text-[10px] text-mist">Sent and received BNB and BEP-20 transfers</p></div><button type="button" onClick={() => void refreshTransactionHistory()} disabled={historyLoading} className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.05] px-2.5 py-1.5 text-[10px] font-bold text-paper disabled:opacity-50"><RefreshCw size={12} className={historyLoading ? 'animate-spin' : ''} /> Refresh</button></div>
              {historyNotice && <div className="rounded-lg border border-warning/20 bg-warning/[0.06] p-2.5 text-[10px] leading-4 text-warning">{historyNotice}</div>}
              {!incomingActivityAvailable && <div className="rounded-lg border border-blue-300/15 bg-blue-400/[0.05] p-2.5 text-[10px] leading-4 text-mist">Address history is powered by Binplorer API. PAXI uses a shared free key by default; it has strict rate limits and recent-history coverage. For more reliable production capacity, add a free personal Binplorer API key to Supabase Edge Function Secrets as BINPLORER_API_KEY. Never put API keys in the Mini App.</div>}
              {historyLoading && transactionHistory.length === 0 ? <div className="py-8 text-center text-xs text-mist"><RefreshCw size={17} className="mx-auto mb-2 animate-spin" />Loading wallet activity…</div> : transactionHistory.length === 0 ? <div className="rounded-xl border border-white/[0.07] bg-black/15 p-5 text-center"><FileText size={24} className="mx-auto text-mist" /><p className="mt-2 text-xs font-semibold text-paper">No transaction records yet</p><p className="mt-1 text-[10px] text-mist">Refresh after your first transfer.</p></div> : <div className="max-h-[48dvh] space-y-2 overflow-y-auto pr-1">{transactionHistory.map(item => {
                const token = item.asset_type === 'token' ? renderedTokens.find(value => value.address.toLowerCase() === (item.asset_contract ?? '').toLowerCase()) : null;
                const decimals = item.decimals ?? (item.asset_type === 'native' ? 18 : (balances?.tokens.find(value => value.address.toLowerCase() === (item.asset_contract ?? '').toLowerCase())?.decimals ?? customTokens.find(value => value.address.toLowerCase() === (item.asset_contract ?? '').toLowerCase())?.decimals ?? 18));
                const symbol = item.symbol ?? (item.asset_type === 'native' ? 'BNB' : (token?.symbol ?? 'BEP-20'));
                const inbound = item.direction === 'received';
                const status = item.receipt_status ?? 'submitted';
                return <button key={`${item.transaction_hash}:${item.event_index ?? item.asset_contract ?? 'native'}`} type="button" onClick={() => void openTransactionReceipt(item)} className="flex w-full items-center justify-between gap-2 rounded-xl border border-white/[0.07] bg-black/15 p-3 text-left transition hover:bg-white/[0.05]"><div className="flex min-w-0 items-center gap-2.5"><TokenLogo symbol={symbol} address={token?.address ?? undefined} logoUrl={token?.address ? marketByAddress.get(token.address.toLowerCase())?.logoUrl : marketByAddress.get(WBNB_ADDRESS)?.logoUrl} size={36}/><span className="min-w-0"><span className="block truncate text-xs font-semibold text-paper">{inbound ? 'Received' : 'Sent'} {formatOnchainUnits(item.amount_base_units, decimals, 6)} {symbol}</span><span className="mt-1 block text-[10px] text-mist">{new Date(item.created_at).toLocaleString()}</span><span className={`mt-1 block text-[10px] font-semibold uppercase tracking-wide ${status === 'confirmed' ? 'text-success' : status === 'failed' ? 'text-danger' : 'text-warning'}`}>{status.replace('_',' ')}</span></span></div><ChevronRight size={15} className="shrink-0 text-mist" /></button>;
              })}</div>}
              <a href={`https://bscscan.com/address/${walletSummary.address}`} target="_blank" rel="noreferrer" className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-amber-200/20 bg-amber-100/[0.06] px-3 py-2 text-xs font-bold text-amber-100">Open full wallet history on BscScan <ExternalLink size={13} /></a>
              <p className="text-[10px] leading-5 text-mist">Activity indexed by <a href="https://binplorer.com" target="_blank" rel="noreferrer" className="font-semibold text-amber-200 underline underline-offset-2">Binplorer API</a> · Showing up to the latest 100 BNB and BEP-20 transfer records. Receipts are verified independently against BNB Chain RPC; use the transaction hash to open BscScan.</p>
            </div>
          )}
        </Modal>
      )}

      {walletAction === 'send' && walletSummary && (
        <Modal title="Send on BNB Smart Chain" onClose={() => { if (!transferBusy) closeWalletAction(); }}>
          <div className="space-y-4">
            {transferStage === 'edit' && <>
              <div className="rounded-xl border border-blue-300/15 bg-blue-400/[0.06] p-3 text-[11px] leading-5 text-mist">Transfers are signed on your device. PAXI never receives your recovery phrase or private key. Only BNB and standard transfers of verified, saved BEP-20 tokens are supported.</div>
              <div className="space-y-2"><label className="block text-xs font-semibold text-paper">Choose asset</label><div className="grid max-h-52 grid-cols-2 gap-2 overflow-y-auto pr-1">
                <button type="button" aria-pressed={transferAssetKey === 'BNB'} onClick={() => { setTransferAssetKey('BNB'); setPreparedTransfer(null); }} className={`flex min-h-14 items-center gap-2 rounded-xl border p-2.5 text-left transition ${transferAssetKey === 'BNB' ? 'border-amber-200/45 bg-amber-100/[0.09]' : 'border-white/10 bg-white/[0.025] hover:bg-white/[0.06]'}`}><TokenLogo symbol="BNB" address={WBNB_ADDRESS} logoUrl={bnbMarket?.logoUrl} size={32}/><span className="min-w-0"><span className="block text-xs font-semibold text-paper">BNB</span><span className="block text-[10px] text-mist">Network gas</span></span></button>
                {renderedTokens.map(token => { const market = marketByAddress.get(token.address.toLowerCase()); const balance = tokenBalanceByAddress.get(token.address.toLowerCase()); return <button key={token.address} type="button" aria-pressed={transferAssetKey.toLowerCase() === token.address.toLowerCase()} onClick={() => { setTransferAssetKey(token.address); setPreparedTransfer(null); }} className={`flex min-h-14 items-center gap-2 rounded-xl border p-2.5 text-left transition ${transferAssetKey.toLowerCase() === token.address.toLowerCase() ? 'border-amber-200/45 bg-amber-100/[0.09]' : 'border-white/10 bg-white/[0.025] hover:bg-white/[0.06]'}`}><TokenLogo symbol={token.symbol} address={token.address} logoUrl={market?.logoUrl} size={32}/><span className="min-w-0"><span className="block truncate text-xs font-semibold text-paper">{token.symbol}</span><span className="block truncate text-[10px] text-mist">{balance ? formatOnchainUnits(balance.rawBalance,balance.decimals,4) : 'Balance unavailable'}</span></span></button>; })}
              </div><p className="text-[10px] leading-4 text-mist">{selectedTransferToken ? `${selectedTransferToken.caption} · ` : 'BNB · '}Select an asset to prepare a transfer. The gas fee is always paid in BNB.</p></div>
              <div className="space-y-2"><label className="block text-xs font-semibold text-paper">Recipient address</label><input value={transferRecipient} onChange={event => { setTransferRecipient(event.target.value); setPreparedTransfer(null); }} autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="0x…" className="h-12 w-full rounded-xl border border-white/10 bg-black/20 px-3 font-mono text-xs text-paper outline-none placeholder:text-mist/60 focus:border-blue-300/50" /></div>
              <div className="space-y-2"><label className="block text-xs font-semibold text-paper">Amount</label><input inputMode="decimal" value={transferAmount} onChange={event => { setTransferAmount(event.target.value); setPreparedTransfer(null); }} placeholder="0.00" className="h-12 w-full rounded-xl border border-white/10 bg-black/20 px-3 text-lg font-semibold text-paper outline-none placeholder:text-mist/60 focus:border-blue-300/50" /></div>
              <button type="button" onClick={() => void reviewTransfer()} disabled={transferBusy || !transferRecipient.trim() || !transferAmount.trim()} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-200 to-amber-400 px-4 py-3 text-sm font-bold text-[#17130b] disabled:opacity-50">{transferBusy ? 'Estimating network fee…' : 'Review transfer'}</button>
            </>}

            {transferStage === 'review' && preparedTransfer && <>
              <div className="rounded-xl border border-white/10 bg-black/20 p-3">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-mist">Review carefully · Blockchain transfers cannot be reversed</p>
                <div className="mt-3 flex justify-between gap-3"><span className="text-xs text-mist">You send</span><span className="text-sm font-bold text-paper">{preparedTransfer.amount} {preparedTransfer.symbol}</span></div>
                <div className="mt-2 flex justify-between gap-3"><span className="text-xs text-mist">Recipient</span><span className="max-w-[66%] break-all text-right font-mono text-[11px] text-paper">{preparedTransfer.recipient}</span></div>
                <div className="mt-2 flex justify-between gap-3"><span className="text-xs text-mist">Estimated network fee</span><span className="text-sm font-bold text-paper">{formatOnchainUnits(preparedTransfer.estimatedFeeWei, 18, 8)} BNB</span></div>
                <div className="mt-2 flex justify-between gap-3"><span className="text-xs text-mist">PAXI transfer fee</span><span className="text-xs font-semibold text-success">0 BNB</span></div>
              </div>
              <div className="space-y-2"><label className="block text-xs font-semibold text-paper">Wallet password</label><input type="password" value={transferPassword} onChange={event => setTransferPassword(event.target.value)} autoComplete="current-password" placeholder="Unlock this wallet to sign locally" className="h-12 w-full rounded-xl border border-white/10 bg-black/20 px-3 text-sm text-paper outline-none placeholder:text-mist/60 focus:border-blue-300/50" /></div>
              <p className="text-[10px] leading-4 text-warning">Double-check the address, asset and amount. The transfer is irreversible after blockchain confirmation. The sender must keep enough BNB for gas.</p>
              <p className="text-[10px] leading-4 text-mist">Safety limits: 5 submissions per 10 minutes, 30 per PAXI account per 24 hours, and 20 per wallet per 24 hours.</p>
              <div className="grid grid-cols-2 gap-2"><button type="button" onClick={() => { setTransferStage('edit'); setPreparedTransfer(null); setTransferPassword(''); }} disabled={transferBusy} className="min-h-12 rounded-xl border border-white/10 bg-white/[0.045] px-3 py-2 text-xs font-semibold text-paper disabled:opacity-50">Back</button><button type="button" onClick={() => void confirmTransfer()} disabled={transferBusy || !transferPassword} className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-200 to-amber-400 px-3 py-2 text-xs font-bold text-[#17130b] disabled:opacity-50">{transferBusy ? 'Signing & submitting…' : 'Confirm & send'}</button></div>
            </>}

            {transferStage === 'sent' && transferHash && <div className="space-y-3 text-center">
              <div className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-success/10 text-success"><CheckCircle2 size={28} /></div>
              <h3 className="text-base font-bold text-paper">Transaction submitted</h3>
              <p className="text-xs leading-5 text-mist">The signed transaction was accepted by the BNB Smart Chain RPC. Check its confirmation status on BscScan.</p>
              <p className="break-all rounded-xl border border-white/10 bg-black/20 p-3 font-mono text-[10px] leading-5 text-paper">{transferHash}</p>
              <a href={`https://bscscan.com/tx/${transferHash}`} target="_blank" rel="noreferrer" className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-amber-200/20 bg-amber-100/[0.06] px-3 py-2 text-xs font-bold text-amber-100">View transaction on BscScan <ExternalLink size={13} /></a>
              <button type="button" onClick={() => { const record = transactionHistory.find(item => item.transaction_hash.toLowerCase() === transferHash.toLowerCase()); if (record) { closeWalletAction(); void openTransactionReceipt(record); } else { setWalletAction(null); setHistoryOpen(true); void refreshTransactionHistory(); } }} className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[0.045] px-3 py-2 text-xs font-bold text-paper"><FileText size={14} /> View transaction receipt</button>
              <button type="button" onClick={closeWalletAction} className="min-h-11 w-full rounded-xl bg-white/10 px-3 py-2 text-xs font-semibold text-paper">Done</button>
            </div>}
            {panelError && <p role="alert" className="rounded-lg border border-danger/20 bg-danger/10 p-2.5 text-xs leading-5 text-danger">{panelError}</p>}
          </div>
        </Modal>
      )}

      {showAddToken && (
        <Modal title="Add a custom BEP-20 token" onClose={() => { setShowAddToken(false); setTokenAddress(''); }}>
          <div className="space-y-4">
            <div className="rounded-xl border border-blue-300/15 bg-blue-400/[0.06] p-3 text-xs leading-5 text-mist"><p className="font-semibold text-amber-100">Free-tier daily allowance</p><p className="mt-1">{formatQuotaText(quota)}</p>{quota?.tier === 'free' && <p className="mt-1 text-[10px]">Allowance is shared across the whole PAXI platform, not per device or browser. It resets at 00:00 UTC.</p>}</div>
            <div className="space-y-2"><label className="block text-xs font-semibold text-paper">Token contract address</label><input value={tokenAddress} onChange={event => setTokenAddress(event.target.value)} autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="0x…" className="h-12 w-full rounded-xl border border-white/10 bg-black/20 px-3 font-mono text-xs text-paper outline-none placeholder:text-mist/60 focus:border-blue-300/50" /></div>
            <p className="text-[10px] leading-4 text-mist">Only BNB Smart Chain (BEP-20) token contracts are accepted. The contract’s name, symbol and decimals are read from BSC before it is saved. A token name or logo is not proof of authenticity.</p>
            <button type="button" onClick={() => void addToken()} disabled={busy || !tokenAddress.trim() || (quota?.tier === 'free' && (quota.remainingToday === 0 || quota.globalRemainingToday === 0))} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-200 to-amber-400 px-4 py-3 text-sm font-bold text-[#17130b] disabled:opacity-50">{busy ? 'Verifying contract…' : <><Plus size={16} /> Verify and add token</>}</button>
          </div>
        </Modal>
      )}
    </section>
  );
};
