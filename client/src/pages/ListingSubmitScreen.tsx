import { useState } from 'react';
import { ArrowLeft, Upload, CheckCircle2 } from 'lucide-react';
import { toast } from 'sonner';
import { trpc } from '@/lib/trpc';
import { WALLET_FEE_ADDRESS } from '@/lib/wallet/swap';

interface ListingSubmitScreenProps {
  onBack: () => void;
}

const NETWORKS = [
  { id: 'bsc', label: 'BNB Smart Chain', stablecoin: 'USDT/USDC (BEP-20)' },
  { id: 'ethereum', label: 'Ethereum', stablecoin: 'USDT/USDC (ERC-20)' },
];

const LISTING_FEE_USD = 1.5;

export default function ListingSubmitScreen({ onBack }: ListingSubmitScreenProps) {
  const [network, setNetwork] = useState(NETWORKS[0].id);
  const [contractAddress, setContractAddress] = useState('');
  const [symbol, setSymbol] = useState('');
  const [name, setName] = useState('');
  const [logo, setLogo] = useState<string | null>(null);
  const [logoPreview, setLogoPreview] = useState<string | null>(null);
  const [twitter, setTwitter] = useState('');
  const [telegram, setTelegram] = useState('');
  const [website, setWebsite] = useState('');
  const [discord, setDiscord] = useState('');
  const [plan, setPlan] = useState('');
  const [feeTxHash, setFeeTxHash] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [autoVerified, setAutoVerified] = useState(false);

  const submit = trpc.listings.submitCommunityListing.useMutation({
    onSuccess: (res) => {
      setAutoVerified(res.autoVerified);
      setSubmitted(true);
    },
    onError: (err) => toast.error(err.message),
  });

  const selectedNetwork = NETWORKS.find((n) => n.id === network)!;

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
    contractAddress.trim().length > 0 &&
    symbol.trim().length > 0 &&
    name.trim().length > 0 &&
    logo &&
    plan.trim().length > 0 &&
    feeTxHash.trim().length > 0;

  const handleSubmit = () => {
    if (!logo) return;
    submit.mutate({
      network,
      contractAddress: contractAddress.trim(),
      symbol: symbol.trim(),
      name: name.trim(),
      logo,
      socials: {
        ...(twitter && { twitter }),
        ...(telegram && { telegram }),
        ...(website && { website }),
        ...(discord && { discord }),
      },
      plan: plan.trim(),
      feeTxHash: feeTxHash.trim(),
    });
  };

  if (submitted) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center px-6">
        <div className="max-w-md text-center space-y-4">
          <CheckCircle2 className="w-14 h-14 text-accent mx-auto" />
          <h1 className="text-xl font-bold text-foreground">
            {autoVerified ? "You're verified!" : 'Submitted for review'}
          </h1>
          <p className="text-sm text-muted-foreground">
            {autoVerified
              ? 'Your token already has enough real trading liquidity, so it was verified automatically - no waiting on manual review. You should see the verified badge in Discover right away.'
              : "Your token listing was submitted and your payment was verified on-chain. Our team will review your information and you'll see the verified badge in Discover once approved."}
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
          <button onClick={onBack} className="text-muted-foreground hover:text-foreground">
            <ArrowLeft className="w-5 h-5" />
          </button>
          <h1 className="text-lg font-bold text-foreground">List Your Token</h1>
        </div>
      </div>

      <div className="max-w-md mx-auto px-6 py-6 space-y-6">
        <div className="glass-card p-4 space-y-1.5">
          <p className="text-sm text-foreground font-medium">Get a verified badge in Discover</p>
          <p className="text-xs text-muted-foreground">
            A one-time ${LISTING_FEE_USD.toFixed(2)} fee gets your token reviewed for a verified listing. Pay in{' '}
            {selectedNetwork.stablecoin} to Paxi's address below, then paste the transaction hash to submit.
          </p>
        </div>

        <Field label="Network">
          <select
            value={network}
            onChange={(e) => setNetwork(e.target.value)}
            className="w-full bg-secondary border border-border rounded-lg py-2.5 px-3.5 text-sm text-foreground outline-none focus:border-accent/50"
          >
            {NETWORKS.map((n) => (
              <option key={n.id} value={n.id}>
                {n.label}
              </option>
            ))}
          </select>
        </Field>

        <Field label="Token Contract Address">
          <TextInput value={contractAddress} onChange={setContractAddress} placeholder="0x..." />
        </Field>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Symbol">
            <TextInput value={symbol} onChange={setSymbol} placeholder="PAXI" />
          </Field>
          <Field label="Name">
            <TextInput value={name} onChange={setName} placeholder="Paxi Token" />
          </Field>
        </div>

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
              onChange={(e) => handleLogoFile(e.target.files?.[0])}
            />
          </label>
        </Field>

        <div className="space-y-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground px-1">Social Links</p>
          <TextInput value={twitter} onChange={setTwitter} placeholder="Twitter/X URL (optional)" />
          <TextInput value={telegram} onChange={setTelegram} placeholder="Telegram URL (optional)" />
          <TextInput value={website} onChange={setWebsite} placeholder="Website URL (optional)" />
          <TextInput value={discord} onChange={setDiscord} placeholder="Discord URL (optional)" />
        </div>

        <Field label="Your plans for this token">
          <textarea
            value={plan}
            onChange={(e) => setPlan(e.target.value)}
            rows={4}
            placeholder="Tell us about your project, roadmap, and community plans..."
            className="w-full bg-secondary border border-border rounded-lg py-2.5 px-3.5 text-sm text-foreground placeholder:text-muted-foreground outline-none focus:border-accent/50 resize-none"
          />
        </Field>

        <div className="glass-card p-4 space-y-2">
          <p className="text-sm text-foreground font-medium">Pay the ${LISTING_FEE_USD.toFixed(2)} listing fee</p>
          <p className="text-xs text-muted-foreground break-all">
            Send {selectedNetwork.stablecoin} to:{' '}
            <span className="text-foreground font-mono">{WALLET_FEE_ADDRESS}</span>
          </p>
          <Field label="Payment transaction hash">
            <TextInput value={feeTxHash} onChange={setFeeTxHash} placeholder="0x..." />
          </Field>
        </div>

        <button
          onClick={handleSubmit}
          disabled={!canSubmit || submit.isPending}
          className="w-full bg-accent hover:bg-accent/90 disabled:opacity-40 disabled:cursor-not-allowed text-accent-foreground font-semibold text-sm py-3 rounded-lg transition-colors"
        >
          {submit.isPending ? 'Verifying payment…' : 'Submit for Review'}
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
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
}) {
  return (
    <input
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      className="w-full bg-secondary border border-border rounded-lg py-2.5 px-3.5 text-sm text-foreground placeholder:text-muted-foreground outline-none focus:border-accent/50"
    />
  );
}
