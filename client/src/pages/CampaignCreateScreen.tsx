import { useState } from 'react';
import { ArrowLeft, CheckCircle2 } from 'lucide-react';
import { toast } from 'sonner';
import { trpc } from '@/lib/trpc';
import { WALLET_FEE_ADDRESS } from '@/lib/wallet/swap';

interface CampaignCreateScreenProps {
  onBack: () => void;
}

export default function CampaignCreateScreen({ onBack }: CampaignCreateScreenProps) {
  const { data: myListings, isLoading: loadingListings } = trpc.listings.myListings.useQuery();
  const verifiedListings = (myListings ?? []).filter((l) => l.status === 'verified');

  const [listingId, setListingId] = useState<number | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [minTokenAmount, setMinTokenAmount] = useState('');
  const [rewardAmount, setRewardAmount] = useState('');
  const [rewardValueUsd, setRewardValueUsd] = useState('');
  const [maxWinners, setMaxWinners] = useState('100');
  const [createdCampaignId, setCreatedCampaignId] = useState<number | null>(null);
  const [poolTxHash, setPoolTxHash] = useState('');
  const [funded, setFunded] = useState(false);

  const selectedListing = verifiedListings.find((l) => l.id === listingId);

  const createCampaign = trpc.campaigns.create.useMutation({
    onSuccess: (res) => {
      setCreatedCampaignId(res.id);
      toast.success('Campaign created as a draft. Fund the pool to activate it.');
    },
    onError: (err) => toast.error(err.message),
  });

  const fundPool = trpc.campaigns.fundPool.useMutation({
    onSuccess: () => setFunded(true),
    onError: (err) => toast.error(err.message),
  });

  const poolAmountUsd =
    Number(rewardValueUsd || 0) * Number(maxWinners || 0) > 0 ? Number(rewardValueUsd) * Number(maxWinners) : 0;

  const canCreate =
    selectedListing &&
    title.trim().length > 0 &&
    minTokenAmount.trim().length > 0 &&
    rewardAmount.trim().length > 0 &&
    rewardValueUsd.trim().length > 0 &&
    Number(maxWinners) > 0;

  const handleCreate = () => {
    if (!selectedListing) return;
    createCampaign.mutate({
      listingId: selectedListing.id,
      title: title.trim(),
      description: description.trim() || undefined,
      minTokenAmount: minTokenAmount.trim(),
      taskTokenSymbol: selectedListing.symbol,
      taskTokenContractAddress: selectedListing.contractAddress,
      taskTokenNetwork: selectedListing.network,
      rewardAmount: rewardAmount.trim(),
      rewardTokenSymbol: selectedListing.symbol,
      rewardTokenContractAddress: selectedListing.contractAddress,
      rewardNetwork: selectedListing.network,
      maxWinners: Number(maxWinners),
    });
  };

  const handleFund = () => {
    if (!createdCampaignId) return;
    fundPool.mutate({ campaignId: createdCampaignId, feeTxHash: poolTxHash.trim(), poolAmountUsd });
  };

  if (funded) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center px-6">
        <div className="max-w-md text-center space-y-4">
          <CheckCircle2 className="w-14 h-14 text-accent mx-auto" />
          <h1 className="text-xl font-bold text-foreground">Campaign is live</h1>
          <p className="text-sm text-muted-foreground">
            Your pool was verified and the campaign is now active in Discover. Winners will claim slots as they
            complete the task.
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
          <h1 className="text-lg font-bold text-foreground">Start a Campaign</h1>
        </div>
      </div>

      <div className="max-w-md mx-auto px-6 py-6 space-y-6">
        {!createdCampaignId ? (
          <>
            {loadingListings ? (
              <p className="text-sm text-muted-foreground">Loading your listings…</p>
            ) : verifiedListings.length === 0 ? (
              <div className="glass-card p-4">
                <p className="text-sm text-foreground font-medium">No verified listing yet</p>
                <p className="text-xs text-muted-foreground mt-1">
                  You need a verified Discover listing before you can run a campaign. Submit and get approved first.
                </p>
              </div>
            ) : (
              <Field label="Which token is this campaign for?">
                <select
                  value={listingId ?? ''}
                  onChange={(e) => setListingId(Number(e.target.value))}
                  className="w-full bg-secondary border border-border rounded-lg py-2.5 px-3.5 text-sm text-foreground outline-none focus:border-accent/50"
                >
                  <option value="" disabled>
                    Select a verified token
                  </option>
                  {verifiedListings.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.symbol} — {l.name}
                    </option>
                  ))}
                </select>
              </Field>
            )}

            <Field label="Campaign title">
              <TextInput value={title} onChange={setTitle} placeholder="Trade $50 of PAXI, win $1.50 back" />
            </Field>

            <Field label="Description (optional)">
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={3}
                placeholder="Explain the promo to your community..."
                className="w-full bg-secondary border border-border rounded-lg py-2.5 px-3.5 text-sm text-foreground placeholder:text-muted-foreground outline-none focus:border-accent/50 resize-none"
              />
            </Field>

            <Field label={`Task: minimum ${selectedListing?.symbol ?? 'token'} amount to trade inside Paxi`}>
              <TextInput value={minTokenAmount} onChange={setMinTokenAmount} placeholder="e.g. 50" />
            </Field>

            <div className="grid grid-cols-2 gap-3">
              <Field label="Reward per winner (tokens)">
                <TextInput value={rewardAmount} onChange={setRewardAmount} placeholder="e.g. 3" />
              </Field>
              <Field label="Reward value (USD, for escrow)">
                <TextInput value={rewardValueUsd} onChange={setRewardValueUsd} placeholder="1.50" />
              </Field>
            </div>

            <Field label="Max winners (first N)">
              <TextInput value={maxWinners} onChange={setMaxWinners} placeholder="100" />
            </Field>

            {poolAmountUsd > 0 && (
              <div className="glass-card p-4">
                <p className="text-sm text-foreground">
                  Total pool to escrow: <span className="font-semibold">${poolAmountUsd.toFixed(2)}</span>
                </p>
                <p className="text-xs text-muted-foreground mt-1">
                  {maxWinners} winners × ${rewardValueUsd || '0'} each
                </p>
              </div>
            )}

            <button
              onClick={handleCreate}
              disabled={!canCreate || createCampaign.isPending}
              className="w-full bg-accent hover:bg-accent/90 disabled:opacity-40 disabled:cursor-not-allowed text-accent-foreground font-semibold text-sm py-3 rounded-lg transition-colors"
            >
              {createCampaign.isPending ? 'Creating…' : 'Create Campaign (Draft)'}
            </button>
          </>
        ) : (
          <div className="space-y-4">
            <div className="glass-card p-4 space-y-2">
              <p className="text-sm text-foreground font-medium">Fund the reward pool to go live</p>
              <p className="text-xs text-muted-foreground break-all">
                Send <span className="text-foreground font-semibold">${poolAmountUsd.toFixed(2)}</span> in USDT/USDC
                to Paxi's address, then paste the transaction hash:
                <br />
                <span className="text-foreground font-mono">{WALLET_FEE_ADDRESS}</span>
              </p>
            </div>
            <Field label="Pool funding transaction hash">
              <TextInput value={poolTxHash} onChange={setPoolTxHash} placeholder="0x..." />
            </Field>
            <button
              onClick={handleFund}
              disabled={poolTxHash.trim().length === 0 || fundPool.isPending}
              className="w-full bg-accent hover:bg-accent/90 disabled:opacity-40 disabled:cursor-not-allowed text-accent-foreground font-semibold text-sm py-3 rounded-lg transition-colors"
            >
              {fundPool.isPending ? 'Verifying payment…' : 'Confirm Funding & Go Live'}
            </button>
          </div>
        )}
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
