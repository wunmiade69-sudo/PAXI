import { useEffect, useState } from 'react';
import { ArrowLeft, Link2, Trash2, ExternalLink, ShieldAlert, Compass } from 'lucide-react';
import { toast } from 'sonner';
import { getUnlockedMnemonic, getStoredAddress } from '@/lib/wallet/vault';
import { walletConnectManager, WC_PROJECT_ID } from '@/lib/wallet/walletconnect';
import { useWalletConnect } from '@/hooks/useWalletConnect';

interface Web3BrowserScreenProps {
  onBack: () => void;
}

// A short, curated starting list - not an endorsement of these specific
// projects, just well-known enough to be a sensible "browse dApps" default.
// Tapping one opens it in a real new tab (a plain website visit) since an
// embedded iframe can't offer any wallet connection anyway - see the notice
// below for why, and how to actually connect once you're there.
const DAPP_DIRECTORY = [
  { name: 'Uniswap', url: 'https://app.uniswap.org', description: 'Swap tokens (Ethereum)' },
  { name: 'PancakeSwap', url: 'https://pancakeswap.finance', description: 'Swap tokens (BNB Smart Chain)' },
  { name: 'OpenSea', url: 'https://opensea.io', description: 'NFT marketplace' },
  { name: 'Etherscan', url: 'https://etherscan.io', description: 'Ethereum block explorer' },
];

export default function Web3BrowserScreen({ onBack }: Web3BrowserScreenProps) {
  const { sessions, pendingProposal, pendingRequest, pair, approveProposal, rejectProposal, approveRequest, rejectRequest, disconnectSession } =
    useWalletConnect();
  const [uri, setUri] = useState('');
  const [connecting, setConnecting] = useState(false);

  useEffect(() => {
    const mnemonic = getUnlockedMnemonic();
    const address = getStoredAddress();
    if (mnemonic && address) walletConnectManager.setSigner(mnemonic, address);
  }, []);

  const handlePair = async () => {
    if (!uri.trim().startsWith('wc:')) {
      toast.error('That doesn\'t look like a WalletConnect link - it should start with "wc:"');
      return;
    }
    setConnecting(true);
    try {
      await pair(uri);
      setUri('');
      toast.success('Connecting… approve the request that appears.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not connect.');
    } finally {
      setConnecting(false);
    }
  };

  // Incoming session request always takes over the screen - never let it
  // sit quietly in a corner where it could be missed or approved by accident.
  if (pendingRequest) {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center px-6">
        <div className="max-w-md w-full glass-card p-5 space-y-4">
          <div className="flex items-center gap-3">
            {pendingRequest.dapp.icons[0] && (
              <img src={pendingRequest.dapp.icons[0]} alt="" className="w-10 h-10 rounded-lg" />
            )}
            <div>
              <p className="font-semibold text-foreground">{pendingRequest.dapp.name}</p>
              <p className="text-xs text-muted-foreground">{pendingRequest.dapp.url}</p>
            </div>
          </div>
          <div className="bg-secondary rounded-lg p-3">
            <p className="text-sm text-foreground">{pendingRequest.summary}</p>
          </div>
          {pendingRequest.method === 'eth_sendTransaction' && (
            <p className="flex items-start gap-1.5 text-xs text-amber-400">
              <ShieldAlert className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              This sends a real, irreversible transaction. Only approve if you trust this dApp.
            </p>
          )}
          <div className="flex gap-2">
            <button onClick={rejectRequest} className="flex-1 bg-secondary text-muted-foreground font-semibold text-sm py-3 rounded-lg">
              Reject
            </button>
            <button
              onClick={approveRequest}
              className="flex-1 bg-accent hover:bg-accent/90 text-accent-foreground font-semibold text-sm py-3 rounded-lg transition-colors"
            >
              Approve
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (pendingProposal) {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center px-6">
        <div className="max-w-md w-full glass-card p-5 space-y-4">
          <div className="flex items-center gap-3">
            {pendingProposal.dapp.icons[0] && <img src={pendingProposal.dapp.icons[0]} alt="" className="w-10 h-10 rounded-lg" />}
            <div>
              <p className="font-semibold text-foreground">{pendingProposal.dapp.name} wants to connect</p>
              <p className="text-xs text-muted-foreground">{pendingProposal.dapp.url}</p>
            </div>
          </div>
          <p className="text-xs text-muted-foreground">
            This lets the dApp see your address and ask you to approve transactions or signatures - it can never move
            funds without your explicit approval each time.
          </p>
          <div className="flex gap-2">
            <button onClick={rejectProposal} className="flex-1 bg-secondary text-muted-foreground font-semibold text-sm py-3 rounded-lg">
              Reject
            </button>
            <button
              onClick={approveProposal}
              className="flex-1 bg-accent hover:bg-accent/90 text-accent-foreground font-semibold text-sm py-3 rounded-lg transition-colors"
            >
              Connect
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background pb-16">
      <div className="sticky top-0 z-40 bg-secondary/50 backdrop-blur-xl border-b border-foreground/5">
        <div className="max-w-md mx-auto px-6 py-4 flex items-center gap-3">
          <button onClick={onBack} className="text-muted-foreground hover:text-foreground">
            <ArrowLeft className="w-5 h-5" />
          </button>
          <h1 className="text-lg font-bold text-foreground">Web3 Browser</h1>
        </div>
      </div>

      <div className="max-w-md mx-auto px-6 py-6 space-y-6">
        {!WC_PROJECT_ID && (
          <div className="glass-card p-4 border border-amber-400/30">
            <p className="text-sm text-foreground font-medium">Not fully set up yet</p>
            <p className="text-xs text-muted-foreground mt-1">
              WalletConnect needs a free Project ID from cloud.reown.com, added to
              client/src/lib/wallet/walletconnect.ts, before connections can actually work.
            </p>
          </div>
        )}

        <div className="glass-card p-4 space-y-2">
          <p className="text-sm text-foreground font-medium flex items-center gap-2">
            <Link2 className="w-4 h-4 text-accent" />
            Connect to a dApp
          </p>
          <p className="text-xs text-muted-foreground">
            On a dApp's website, look for "Connect Wallet" → "WalletConnect" and copy the link (or scan its QR with
            your camera app to get the link) - then paste it here.
          </p>
          <div className="flex gap-2">
            <input
              value={uri}
              onChange={(e) => setUri(e.target.value)}
              placeholder="wc:..."
              className="flex-1 bg-secondary border border-border rounded-lg py-2.5 px-3.5 text-sm text-foreground font-mono outline-none focus:border-accent/50"
            />
            <button
              onClick={handlePair}
              disabled={connecting || !uri.trim()}
              className="bg-accent hover:bg-accent/90 disabled:opacity-40 text-accent-foreground font-semibold text-sm px-4 rounded-lg transition-colors"
            >
              {connecting ? '…' : 'Connect'}
            </button>
          </div>
        </div>

        {sessions.length > 0 && (
          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground px-1">Connected dApps</p>
            {sessions.map((s) => (
              <div key={s.topic} className="glass-card p-3 flex items-center justify-between">
                <div className="flex items-center gap-2.5 min-w-0">
                  {s.dapp.icons[0] && <img src={s.dapp.icons[0]} alt="" className="w-8 h-8 rounded-lg shrink-0" />}
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-foreground truncate">{s.dapp.name}</p>
                    <p className="text-xs text-muted-foreground truncate">{s.dapp.url}</p>
                  </div>
                </div>
                <button onClick={() => disconnectSession(s.topic)} className="text-muted-foreground hover:text-destructive shrink-0 ml-2">
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        )}

        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground px-1 flex items-center gap-1.5">
            <Compass className="w-3.5 h-3.5" /> Discover dApps
          </p>
          {DAPP_DIRECTORY.map((d) => (
            <a
              key={d.url}
              href={d.url}
              target="_blank"
              rel="noreferrer"
              className="glass-card p-3 flex items-center justify-between hover:bg-foreground/5 transition-colors"
            >
              <div>
                <p className="text-sm font-semibold text-foreground">{d.name}</p>
                <p className="text-xs text-muted-foreground">{d.description}</p>
              </div>
              <ExternalLink className="w-4 h-4 text-muted-foreground shrink-0" />
            </a>
          ))}
          <p className="text-[11px] text-muted-foreground px-1 pt-1">
            Opens in your regular browser - once there, use "Connect Wallet" → "WalletConnect" and bring the link
            back here.
          </p>
        </div>
      </div>
    </div>
  );
}
