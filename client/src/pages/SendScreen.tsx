import { useEffect, useState } from 'react';
import { ArrowLeft, CheckCircle2, AlertTriangle, BookUser } from 'lucide-react';
import { toast } from 'sonner';
import {
  Drawer,
  DrawerContent,
  DrawerHeader,
  DrawerTitle,
} from '@/components/ui/drawer';
import { ASSETS, NETWORKS, assetKey } from '@/lib/wallet/chains';
import { isValidAddressForChainType } from '@/lib/wallet/engine';
import { estimateEvmGasFee } from '@/lib/wallet/balances';
import { sendEvmAsset, sendSolanaAsset } from '@/lib/wallet/send';
import { sendBitcoinAsset } from '@/lib/wallet/bitcoin';
import TransactionAuthSheet from '@/components/TransactionAuthSheet';
import { describeTxError } from '@/lib/wallet/errors';
import { getStoredAddress, getUnlockedMnemonic, isActiveWalletWatchOnly } from '@/lib/wallet/vault';
import { getAddressForChainType } from '@/lib/wallet/engine';
import { customTokenToAsset, getCustomTokens } from '@/lib/wallet/customTokens';
import { addTxRecord } from '@/lib/wallet/txHistory';
import AssetPickerDrawer from '@/components/AssetPickerDrawer';
import AddressBookScreen from '@/pages/AddressBookScreen';

interface SendScreenProps {
  onBack: () => void;
}

type Step = 'form' | 'confirm' | 'sending' | 'done';

export default function SendScreen({ onBack }: SendScreenProps) {
  const allAssets = [...ASSETS, ...getCustomTokens().map(customTokenToAsset)];
  // Keyed by symbol+network, not bare symbol - USDT/USDC each exist on more
  // than one chain, and picking one by symbol alone would silently resolve
  // to whichever entry happens to come first in the list.
  const [selectedKey, setSelectedKey] = useState(assetKey(allAssets[0]));
  const [recipient, setRecipient] = useState('');
  const [amount, setAmount] = useState('');
  const [step, setStep] = useState<Step>('form');
  const [error, setError] = useState('');
  const [gasEstimate, setGasEstimate] = useState<Awaited<ReturnType<typeof estimateEvmGasFee>>>(null);
  const [txResult, setTxResult] = useState<{ hash: string; explorerUrl?: string } | null>(null);
  const [showContacts, setShowContacts] = useState(false);
  const [showAuthGate, setShowAuthGate] = useState(false);

  const asset = allAssets.find((a) => assetKey(a) === selectedKey) ?? allAssets[0];
  const network = NETWORKS[asset.network];
  const fromAddress = getStoredAddress() ?? '';
  const isEvm = network.chainType === 'evm';
  const isSol = network.chainType === 'sol';
  const isBtc = network.chainType === 'btc';
  const isSendSupported = isEvm || isSol || isBtc;
  const isWatchOnly = isActiveWalletWatchOnly();

  useEffect(() => {
    setError('');
    setGasEstimate(null);
  }, [selectedKey, recipient, amount]);

  const handleReview = async () => {
    setError('');
    if (!isSendSupported) {
      setError(`${asset.symbol} sending isn't supported yet - see Known Gaps in the README.`);
      return;
    }
    if (!recipient || !isValidAddressForChainType(recipient, network.chainType)) {
      setError('Enter a valid recipient address for this network.');
      return;
    }
    const numericAmount = Number(amount);
    if (!amount || isNaN(numericAmount) || numericAmount <= 0) {
      setError('Enter an amount greater than 0.');
      return;
    }
    if (!network.rpcUrl) {
      setError(`${network.label} RPC isn't configured yet.`);
      return;
    }

    if (isEvm) {
      const estimate = await estimateEvmGasFee(asset.network, fromAddress, recipient, asset.isNative ? amount : '0');
      setGasEstimate(estimate);
    } else {
      // Solana fees are small/fixed; Bitcoin's fee is computed internally
      // during send (UTXO selection + sat/vByte rate) - neither needs this
      // EVM-specific up-front estimate.
      setGasEstimate(null);
    }
    setStep('confirm');
  };

  const handleConfirmSend = async () => {
    const mnemonic = getUnlockedMnemonic();
    if (!mnemonic) {
      setError('Session locked. Please unlock your wallet again.');
      setStep('form');
      return;
    }
    setStep('sending');
    try {
      const result = isSol
        ? await sendSolanaAsset({ mnemonic, asset, toAddress: recipient, amount })
        : isBtc
          ? await sendBitcoinAsset({ mnemonic, toAddress: recipient, amountBtc: amount })
          : await sendEvmAsset({ mnemonic, asset, toAddress: recipient, amount });
      setTxResult(result);
      setStep('done');
      toast.success('Transaction broadcast');
      addTxRecord({
        type: 'send',
        networkId: asset.network,
        hash: result.hash,
        explorerUrl: result.explorerUrl,
        fromSymbol: asset.symbol,
        fromAmount: amount,
        counterparty: recipient,
      });
    } catch (err) {
      setError(describeTxError(err));
      setStep('confirm');
    }
  };

  return (
    <div className="min-h-screen bg-background flex flex-col px-6 py-8">
      <div className="flex items-center justify-between mb-8">
        <button onClick={onBack} className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground transition-colors">
          <ArrowLeft className="w-4 h-4" />
          Back
        </button>
        <h1 className="text-2xl font-bold text-accent">Send</h1>
        <div className="w-10" />
      </div>

      <div className="flex-1 max-w-md mx-auto w-full">
        {step === 'form' && (
          <div className="space-y-4">
            {isWatchOnly && (
              <div className="flex items-start gap-2.5 bg-yellow-900/20 border border-yellow-500/30 rounded-lg p-4">
                <AlertTriangle className="w-4 h-4 text-yellow-500 shrink-0 mt-0.5" />
                <p className="text-sm text-yellow-400">
                  This is a watch-only wallet - there are no keys stored on this device to sign with. Switch to a
                  wallet you hold the keys for to send.
                </p>
              </div>
            )}
            <div>
              <label className="text-sm text-muted-foreground mb-2 block">Asset</label>
              <AssetPickerDrawer
                label="Choose asset to send"
                assets={allAssets}
                selected={asset}
                showNetwork
                onSelect={(a) => setSelectedKey(assetKey(a))}
              />
              {!isSendSupported && (
                <p className="flex items-start gap-1.5 text-xs text-yellow-400 mt-2">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>
                    {asset.symbol} sending isn't wired up yet (needs a {network.chainType.toUpperCase()}{' '}
                    signing library). UI is ready; broadcasting isn't.
                  </span>
                </p>
              )}
            </div>

            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="text-sm text-muted-foreground">Recipient Address</label>
                <button
                  type="button"
                  onClick={() => setShowContacts(true)}
                  className="flex items-center gap-1 text-xs font-medium text-accent hover:text-accent/80 transition-colors"
                >
                  <BookUser className="w-3.5 h-3.5" />
                  Contacts
                </button>
              </div>
              <input
                type="text"
                value={recipient}
                onChange={(e) => setRecipient(e.target.value)}
                placeholder="0x..."
                className="w-full bg-secondary border border-border rounded-lg p-3 text-foreground placeholder:text-muted-foreground font-mono text-sm"
              />
            </div>

            <div>
              <label className="text-sm text-muted-foreground mb-2 block">Amount</label>
              <div className="relative">
                <input
                  type="number"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="0.00"
                  className="w-full bg-secondary border border-border rounded-lg p-3 pr-20 text-foreground placeholder:text-muted-foreground"
                />
                <span className="absolute right-3 top-3 text-muted-foreground text-sm">{asset.symbol}</span>
              </div>
            </div>

            {error && (
              <div className="bg-destructive/10 border border-destructive/30 rounded-lg p-3">
                <p className="text-sm text-destructive">{error}</p>
              </div>
            )}

            <button
              onClick={handleReview}
              disabled={isWatchOnly}
              className="w-full bg-accent hover:bg-accent/90 disabled:bg-muted disabled:text-muted-foreground text-accent-foreground font-semibold py-3 rounded-lg transition-colors"
            >
              Review Transaction
            </button>
          </div>
        )}

        {step === 'confirm' && (
          <div className="space-y-4">
            <div className="glass-card space-y-3">
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">Asset</span>
                <span className="text-foreground font-semibold">
                  {asset.name} ({asset.symbol})
                </span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">Network</span>
                <span className="text-foreground">{network.label}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">To</span>
                <span className="text-foreground font-mono text-xs break-all text-right max-w-[60%]">{recipient}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">Amount</span>
                <span className="text-foreground font-semibold">
                  {amount} {asset.symbol}
                </span>
              </div>
              <div className="flex justify-between text-sm border-t border-border pt-3">
                <span className="text-muted-foreground">Estimated network fee</span>
                <span className="text-foreground">
                  {gasEstimate ? `${Number(gasEstimate.estimatedFeeNative).toFixed(6)} ${network.nativeSymbol}` : '—'}
                </span>
              </div>
            </div>

            <div className="flex items-start gap-2.5 bg-yellow-900/20 border border-yellow-500/30 rounded-lg p-4">
              <AlertTriangle className="w-4 h-4 text-yellow-500 shrink-0 mt-0.5" />
              <p className="text-sm text-yellow-300">
                This sends a real on-chain transaction. Double-check the address - it can't be reversed.
              </p>
            </div>

            {error && (
              <div className="bg-destructive/10 border border-destructive/30 rounded-lg p-3">
                <p className="text-sm text-destructive">{error}</p>
              </div>
            )}

            <button
              onClick={() => setShowAuthGate(true)}
              className="w-full bg-accent hover:bg-accent/90 text-accent-foreground font-semibold py-3 rounded-lg transition-colors"
            >
              Confirm &amp; Send
            </button>
            <button
              onClick={() => setStep('form')}
              className="w-full bg-secondary hover:bg-muted text-foreground font-semibold py-3 rounded-lg transition-colors"
            >
              Edit
            </button>
          </div>
        )}

        {step === 'sending' && (
          <div className="text-center py-16">
            <div className="animate-spin w-10 h-10 border-4 border-accent border-t-transparent rounded-full mx-auto mb-4" />
            <p className="text-muted-foreground">Broadcasting transaction...</p>
          </div>
        )}

        {step === 'done' && txResult && (
          <div className="text-center py-8 space-y-4">
            <CheckCircle2 className="w-16 h-16 text-accent mx-auto" />
            <h2 className="text-2xl font-bold text-foreground">Transaction Sent</h2>
            <p className="text-xs font-mono text-accent break-all">{txResult.hash}</p>
            {txResult.explorerUrl && (
              <a
                href={txResult.explorerUrl}
                target="_blank"
                rel="noreferrer"
                className="text-accent underline text-sm block"
              >
                View on explorer
              </a>
            )}
            <button
              onClick={onBack}
              className="w-full bg-accent hover:bg-accent/90 text-accent-foreground font-semibold py-3 rounded-lg transition-colors mt-4"
            >
              Done
            </button>
          </div>
        )}
      </div>

      <Drawer open={showContacts} onOpenChange={setShowContacts}>
        <DrawerContent className="max-h-[85vh]">
          <DrawerHeader className="text-left">
            <DrawerTitle>Pick a contact</DrawerTitle>
          </DrawerHeader>
          <div className="overflow-y-auto">
            <AddressBookScreen
              embedded
              onBack={() => setShowContacts(false)}
              onPick={(address) => {
                setRecipient(address);
                setShowContacts(false);
              }}
            />
          </div>
        </DrawerContent>
      </Drawer>

      <TransactionAuthSheet
        open={showAuthGate}
        actionLabel={`Send ${amount} ${asset.symbol}`}
        onSuccess={() => {
          setShowAuthGate(false);
          handleConfirmSend();
        }}
        onCancel={() => setShowAuthGate(false)}
      />
    </div>
  );
}
