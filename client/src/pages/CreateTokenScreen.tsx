import { useState } from 'react';
import { ArrowLeft, Upload, CheckCircle2, AlertTriangle } from 'lucide-react';
import { toast } from 'sonner';
import { trpc } from '@/lib/trpc';
import { getUnlockedMnemonic } from '@/lib/wallet/vault';
import { createTokenOnChain, isCreationSupported, CREATION_FEE_USD } from '@/lib/wallet/tokenFactory';
import { describeChainError } from '@/lib/wallet/chainErrors';

interface CreateTokenScreenProps {
  onBack: () => void;
}

const NETWORK = 'bsc'; // only network wired up for creation right now - see tokenFactory.ts

export default function CreateTokenScreen({ onBack }: CreateTokenScreenProps) {
  const [tokenName, setTokenName] = useState('');
  const [tokenSymbol, setTokenSymbol] = useState('');
  const [initialSupply, setInitialSupply] = useState('1000000');
  const [logo, setLogo] = useState<string | null>(null);
  const [logoPreview, setLogoPreview] = useState<string | null>(null);
  const [twitter, setTwitter] = useState('');
  const [telegram, setTelegram] = useState('');
  const [website, setWebsite] = useState('');

  const [status, setStatus] = useState<'idle' | 'approving' | 'creating' | 'saving' | 'done'>('idle');
  const [createdAddress, setCreatedAddress] = useState<string | null>(null);
  const [pendingSave, setPendingSave] = useState<{ tokenAddress: string; createTxHash: string } | null>(null);

  const recordCreatedToken = trpc.listings.recordCreatedToken.useMutation();

  const supported = isCreationSupported(NETWORK);

  const handleLogoFile = (file: File | undefined) => {
    if (!file) return;
    if (file.size > 500 * 1024) {
      toast.error('Logo must be under 500KB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result as string;
      setLogo(result);
      setLogoPreview(result);
    };
    reader.readAsDataURL(file);
  };

  const canSubmit =
    tokenName.trim().length > 0 &&
    tokenSymbol.trim().length > 0 &&
    Number(initialSupply) > 0 &&
    logo &&
    status === 'idle' &&
    !pendingSave;

  const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

  /** The token itself is already live on-chain by the time this runs - this
   * only saves the logo + marks it verified in Paxi's records. A network
   * blip here shouldn't strand an already-deployed token, so this retries a
   * couple of times automatically before falling back to a manual retry button. */
  const trySave = async (result: { tokenAddress: string; createTxHash: string }) => {
    if (!logo) return;
    setStatus('saving');
    setPendingSave(null);

    const attempt = async () =>
      recordCreatedToken.mutateAsync({
        network: NETWORK,
        contractAddress: result.tokenAddress,
        symbol: tokenSymbol.trim(),
        name: tokenName.trim(),
        logo,
        socials: {
          ...(twitter && { twitter }),
          ...(telegram && { telegram }),
          ...(website && { website }),
        },
        feeTxHash: result.createTxHash,
        feeAmountUsd: CREATION_FEE_USD.toFixed(2),
      });

    for (let i = 0; i < 3; i++) {
      try {
        await attempt();
        setCreatedAddress(result.tokenAddress);
        setStatus('done');
        return;
      } catch (err) {
        if (i < 2) {
          await sleep(1500);
          continue;
        }
        // Out of automatic retries - keep the result around so the button below can retry manually
        // without re-deploying (that already succeeded and shouldn't be repeated).
        setPendingSave(result);
        setStatus('idle');
        toast.error(
          err instanceof Error
            ? `Token deployed at ${result.tokenAddress}, but saving its logo keeps failing: ${err.message}`
            : `Token deployed at ${result.tokenAddress}, but saving its logo keeps failing.`
        );
      }
    }
  };

  const handleCreate = async () => {
    if (!logo) return;
    const mnemonic = getUnlockedMnemonic();
    if (!mnemonic) {
      toast.error('Unlock your wallet first.');
      return;
    }

    let onChainResult: { tokenAddress: string; createTxHash: string };
    try {
      onChainResult = await createTokenOnChain({
        mnemonic,
        network: NETWORK,
        tokenName: tokenName.trim(),
        tokenSymbol: tokenSymbol.trim(),
        initialSupply: initialSupply.trim(),
        onStatus: setStatus,
      });
    } catch (err) {
      toast.error(describeChainError(err, { feeSymbol: 'USDT' }));
      setStatus('idle');
      return;
    }

    await trySave(onChainResult);
  };

  if (!supported) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center px-6">
        <div className="max-w-md text-center space-y-3">
          <AlertTriangle className="w-12 h-12 text-muted-foreground mx-auto" />
          <h1 className="text-lg font-bold text-foreground">Not set up yet</h1>
          <p className="text-sm text-muted-foreground">
            The token-creation contract hasn't been deployed to BSC mainnet yet - once it is, its address needs to
            be added to <span className="font-mono text-xs">tokenFactory.ts</span>.
          </p>
          <button onClick={onBack} className="text-accent text-sm font-medium">
            Go back
          </button>
        </div>
      </div>
    );
  }

  if (status === 'done' && createdAddress) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center px-6">
        <div className="max-w-md text-center space-y-4">
          <CheckCircle2 className="w-14 h-14 text-accent mx-auto" />
          <h1 className="text-xl font-bold text-foreground">Token created</h1>
          <p className="text-sm text-muted-foreground font-mono break-all">{createdAddress}</p>
          <p className="text-sm text-muted-foreground">
            It's live on BSC, verified in Discover, and its logo will show automatically for anyone who imports it.
          </p>
          <button
            onClick={onBack}
            className="bg-accent hover:bg-accent/90 text-accent-foreground font-semibold text-sm px-6 py-3 rounded-lg transition-colors"
          >
            Done
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background pb-16">
      <div className="sticky top-0 z-40 bg-secondary/50 backdrop-blur-xl border-b border-foreground/5">
        <div className="max-w-md mx-auto px-6 py-4 flex items-center gap-3">
          <button onClick={onBack} className="text-muted-foreground hover:text-foreground" disabled={status !== 'idle'}>
            <ArrowLeft className="w-5 h-5" />
          </button>
          <h1 className="text-lg font-bold text-foreground">Create a Token</h1>
        </div>
      </div>

      <div className="max-w-md mx-auto px-6 py-6 space-y-6">
        <div className="glass-card p-4 space-y-1.5">
          <p className="text-sm text-foreground font-medium">Deploy a real token on BNB Smart Chain</p>
          <p className="text-xs text-muted-foreground">
            One-time ${CREATION_FEE_USD.toFixed(2)} fee (USDT), paid automatically in the same transaction. This is
            a real, immutable, permanent on-chain deployment on mainnet — double check everything before confirming.
          </p>
        </div>

        {pendingSave && (
          <div className="glass-card p-4 space-y-2 border border-amber-400/30">
            <p className="text-sm text-foreground font-medium">Your token is live, but wasn't saved yet</p>
            <p className="text-xs text-muted-foreground font-mono break-all">{pendingSave.tokenAddress}</p>
            <p className="text-xs text-muted-foreground">
              The deployment succeeded on-chain - only saving the logo/verification failed, likely a brief connection
              issue. Nothing was lost; just retry.
            </p>
            <button
              onClick={() => trySave(pendingSave)}
              className="w-full bg-accent hover:bg-accent/90 text-accent-foreground font-semibold text-sm py-2.5 rounded-lg transition-colors"
            >
              Retry Saving
            </button>
          </div>
        )}

        <Field label="Token name">
          <TextInput value={tokenName} onChange={setTokenName} placeholder="My Awesome Token" disabled={status !== 'idle'} />
        </Field>
        <Field label="Symbol">
          <TextInput value={tokenSymbol} onChange={setTokenSymbol} placeholder="MAT" disabled={status !== 'idle'} />
        </Field>
        <Field label="Initial supply">
          <TextInput value={initialSupply} onChange={setInitialSupply} placeholder="1000000" disabled={status !== 'idle'} />
        </Field>

        <Field label="Logo (max 500KB)">
          <label className="flex items-center gap-3 bg-secondary border border-dashed border-border rounded-lg py-3 px-3.5 cursor-pointer">
            {logoPreview ? (
              <img src={logoPreview} alt="Logo preview" className="w-10 h-10 rounded-full object-cover" />
            ) : (
              <Upload className="w-5 h-5 text-muted-foreground" />
            )}
            <span className="text-sm text-muted-foreground">{logoPreview ? 'Change logo' : 'Upload logo image'}</span>
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp,image/svg+xml"
              className="hidden"
              disabled={status !== 'idle'}
              onChange={(e) => handleLogoFile(e.target.files?.[0])}
            />
          </label>
        </Field>

        <div className="space-y-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground px-1">
            Social Links (optional)
          </p>
          <TextInput value={twitter} onChange={setTwitter} placeholder="Twitter/X URL" disabled={status !== 'idle'} />
          <TextInput value={telegram} onChange={setTelegram} placeholder="Telegram URL" disabled={status !== 'idle'} />
          <TextInput value={website} onChange={setWebsite} placeholder="Website URL" disabled={status !== 'idle'} />
        </div>

        <button
          onClick={handleCreate}
          disabled={!canSubmit}
          className="w-full bg-accent hover:bg-accent/90 disabled:opacity-40 disabled:cursor-not-allowed text-accent-foreground font-semibold text-sm py-3 rounded-lg transition-colors"
        >
          {status === 'idle' && `Create Token — Pay $${CREATION_FEE_USD.toFixed(2)}`}
          {status === 'approving' && 'Approving fee payment…'}
          {status === 'creating' && 'Deploying token on-chain…'}
          {status === 'saving' && 'Saving logo & verifying…'}
        </button>
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <p className="text-xs font-medium text-muted-foreground px-1">{label}</p>
      {children}
    </div>
  );
}

function TextInput({
  value,
  onChange,
  placeholder,
  disabled,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  disabled?: boolean;
}) {
  return (
    <input
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      disabled={disabled}
      className="w-full bg-secondary border border-border rounded-lg py-2.5 px-3.5 text-sm text-foreground placeholder:text-muted-foreground outline-none focus:border-accent/50 disabled:opacity-50"
    />
  );
}
