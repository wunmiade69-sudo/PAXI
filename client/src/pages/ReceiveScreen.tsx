import { useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { toast } from 'sonner';
import { ArrowLeft, Copy, Check, Info, AlertTriangle } from 'lucide-react';
import { getStoredAddress, getUnlockedMnemonic } from '@/lib/wallet/vault';
import { getAddressForChainType } from '@/lib/wallet/engine';
import { NETWORKS } from '@/lib/wallet/chains';

interface ReceiveScreenProps {
  onBack: () => void;
}

// Every EVM network shares the wallet's one EVM address.
const EVM_NETWORK_IDS = Object.values(NETWORKS)
  .filter((n) => n.chainType === 'evm')
  .map((n) => n.id);

export default function ReceiveScreen({ onBack }: ReceiveScreenProps) {
  const [networkId, setNetworkId] = useState(EVM_NETWORK_IDS[0]);
  const [isCopied, setIsCopied] = useState(false);

  const network = NETWORKS[networkId];
  const evmAddress = getStoredAddress() ?? '';
  const mnemonic = getUnlockedMnemonic();
  const solAddress = mnemonic ? getAddressForChainType(mnemonic, 'sol') : null;
  const btcAddress = mnemonic ? getAddressForChainType(mnemonic, 'btc') : null;

  const isSupported = network.chainType === 'evm' || network.chainType === 'sol' || network.chainType === 'btc';
  const displayAddress =
    network.chainType === 'evm' ? evmAddress : network.chainType === 'sol' ? solAddress : network.chainType === 'btc' ? btcAddress : null;
  const needsUnlock = (network.chainType === 'sol' || network.chainType === 'btc') && !mnemonic;

  const handleCopy = () => {
    if (!displayAddress) return;
    navigator.clipboard.writeText(displayAddress);
    setIsCopied(true);
    toast.success('Address copied!');
    setTimeout(() => setIsCopied(false), 2000);
  };

  return (
    <div className="min-h-screen bg-background flex flex-col px-6 py-8">
      <div className="flex items-center justify-between mb-8">
        <button onClick={onBack} className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground transition-colors">
          <ArrowLeft className="w-4 h-4" />
          Back
        </button>
        <h1 className="text-2xl font-bold text-accent">Receive</h1>
        <div className="w-10" />
      </div>

      <div className="flex-1 max-w-md mx-auto w-full space-y-6">
        <div>
          <label className="text-sm text-muted-foreground mb-2 block">Network</label>
          <select
            value={networkId}
            onChange={(e) => setNetworkId(e.target.value)}
            className="w-full bg-secondary border border-border rounded-lg p-3 text-foreground"
          >
            {Object.values(NETWORKS).map((n) => (
              <option key={n.id} value={n.id}>
                {n.label}
              </option>
            ))}
          </select>
        </div>

        {isSupported && displayAddress ? (
          <>
            <div className="glass-card flex flex-col items-center py-8">
              <div className="bg-white p-4 rounded-xl">
                <QRCodeSVG value={displayAddress} size={200} />
              </div>
              <p className="text-xs text-muted-foreground mt-4">Scan to receive funds on {network.label}</p>
            </div>

            <div className="bg-secondary border border-border rounded-lg p-4">
              <p className="text-xs text-muted-foreground mb-2">Your Address</p>
              <div className="flex items-center gap-2">
                <p className="text-sm font-mono text-accent flex-1 break-all">{displayAddress}</p>
                <button onClick={handleCopy} className="text-muted-foreground hover:text-foreground transition-colors flex-shrink-0">
                  {isCopied ? <Check className="w-4 h-4 text-accent" /> : <Copy className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div className="flex items-start gap-2.5 bg-accent/10 border border-accent/30 rounded-lg p-4">
              <Info className="w-4 h-4 text-accent shrink-0 mt-0.5" />
              <p className="text-sm text-foreground/80">
                {network.chainType === 'evm'
                  ? `This address works for every EVM network (Ethereum, BNB Smart Chain, PAXI). Only send assets that exist on ${network.label} to it.`
                  : network.chainType === 'sol'
                    ? `This is your Solana address. Only send SOL or Solana SPL tokens (like Solana USDT/USDC) to it.`
                    : `This is your Bitcoin address (native SegWit, bc1...). Only send BTC to it.`}
              </p>
            </div>
          </>
        ) : needsUnlock ? (
          <div className="flex items-start gap-2.5 bg-yellow-900/20 border border-yellow-500/30 rounded-lg p-4">
            <AlertTriangle className="w-4 h-4 text-yellow-500 shrink-0 mt-0.5" />
            <p className="text-sm text-yellow-300">Unlock your wallet to view your Solana address.</p>
          </div>
        ) : (
          <div className="flex items-start gap-2.5 bg-yellow-900/20 border border-yellow-500/30 rounded-lg p-4">
            <AlertTriangle className="w-4 h-4 text-yellow-500 shrink-0 mt-0.5" />
            <p className="text-sm text-yellow-300">
              {network.label} address generation isn't wired up yet - it needs a BIP-32/bech32 (bitcoinjs-lib)
              derivation library that isn't installed. See the README "Known Gaps".
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
