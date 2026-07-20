import { useState } from 'react';
import { ArrowLeft, Check, X, Twitter, Send as TelegramIcon, Globe } from 'lucide-react';
import { toast } from 'sonner';
import { trpc } from '@/lib/trpc';

interface AdminReviewScreenProps {
  onBack: () => void;
}

export default function AdminReviewScreen({ onBack }: AdminReviewScreenProps) {
  const [tab, setTab] = useState<'listings' | 'campaigns'>('listings');

  return (
    <div className="min-h-screen bg-background pb-16">
      <div className="sticky top-0 z-40 bg-secondary/50 backdrop-blur-xl border-b border-foreground/5">
        <div className="max-w-md mx-auto px-6 py-4 flex items-center gap-3">
          <button onClick={onBack} className="text-muted-foreground hover:text-foreground">
            <ArrowLeft className="w-5 h-5" />
          </button>
          <h1 className="text-lg font-bold text-foreground">Admin Review</h1>
        </div>
        <div className="max-w-md mx-auto px-6 pb-3 flex gap-2">
          <TabButton active={tab === 'listings'} onClick={() => setTab('listings')} label="Pending Listings" />
          <TabButton active={tab === 'campaigns'} onClick={() => setTab('campaigns')} label="Campaign Payouts" />
        </div>
      </div>

      <div className="max-w-md mx-auto px-6 py-6">
        {tab === 'listings' ? <PendingListings /> : <CampaignPayouts />}
      </div>
    </div>
  );
}

function TabButton({ active, onClick, label }: { active: boolean; onClick: () => void; label: string }) {
  return (
    <button
      onClick={onClick}
      className={`text-xs font-semibold px-3 py-1.5 rounded-full transition-colors ${
        active ? 'bg-accent text-accent-foreground' : 'bg-secondary text-muted-foreground'
      }`}
    >
      {label}
    </button>
  );
}

function PendingListings() {
  const utils = trpc.useUtils();
  const { data: pending, isLoading } = trpc.listings.adminListPending.useQuery();
  const [rejectingId, setRejectingId] = useState<number | null>(null);
  const [rejectionReason, setRejectionReason] = useState('');

  const review = trpc.listings.adminReview.useMutation({
    onSuccess: () => {
      utils.listings.adminListPending.invalidate();
      setRejectingId(null);
      setRejectionReason('');
    },
    onError: (err) => toast.error(err.message),
  });

  if (isLoading) return <p className="text-sm text-muted-foreground">Loading…</p>;
  if (!pending || pending.length === 0) {
    return <p className="text-sm text-muted-foreground">No listings waiting for review.</p>;
  }

  return (
    <div className="space-y-4">
      {pending.map((listing) => (
        <div key={listing.id} className="glass-card p-4 space-y-3">
          <div className="flex items-center gap-3">
            {listing.logoKey && (
              <img
                src={`/manus-storage/${listing.logoKey}`}
                alt={listing.symbol}
                className="w-10 h-10 rounded-full object-cover"
              />
            )}
            <div>
              <p className="text-sm font-semibold text-foreground">
                {listing.name} ({listing.symbol})
              </p>
              <p className="text-xs text-muted-foreground font-mono break-all">{listing.contractAddress}</p>
              <p className="text-xs text-muted-foreground">{listing.network}</p>
            </div>
          </div>

          {listing.plan && <p className="text-xs text-foreground/80">{listing.plan}</p>}

          {listing.socials && (
            <div className="flex gap-3 text-muted-foreground">
              {listing.socials.twitter && <Twitter className="w-4 h-4" />}
              {listing.socials.telegram && <TelegramIcon className="w-4 h-4" />}
              {listing.socials.website && <Globe className="w-4 h-4" />}
            </div>
          )}

          <p className="text-xs text-muted-foreground">
            Fee tx: <span className="font-mono break-all">{listing.feeTxHash}</span> (${listing.feeAmountUsd} verified)
          </p>

          {rejectingId === listing.id ? (
            <div className="space-y-2">
              <input
                value={rejectionReason}
                onChange={(e) => setRejectionReason(e.target.value)}
                placeholder="Reason for rejection..."
                className="w-full bg-secondary border border-border rounded-lg py-2 px-3 text-sm text-foreground outline-none focus:border-accent/50"
              />
              <div className="flex gap-2">
                <button
                  onClick={() =>
                    review.mutate({ id: listing.id, decision: 'rejected', rejectionReason: rejectionReason.trim() || undefined })
                  }
                  className="flex-1 bg-destructive/90 hover:bg-destructive text-white text-xs font-semibold py-2 rounded-lg"
                >
                  Confirm Reject
                </button>
                <button
                  onClick={() => setRejectingId(null)}
                  className="flex-1 bg-secondary text-muted-foreground text-xs font-semibold py-2 rounded-lg"
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <div className="flex gap-2">
              <button
                onClick={() => review.mutate({ id: listing.id, decision: 'verified' })}
                className="flex-1 flex items-center justify-center gap-1.5 bg-accent hover:bg-accent/90 text-accent-foreground text-xs font-semibold py-2 rounded-lg"
              >
                <Check className="w-3.5 h-3.5" /> Approve
              </button>
              <button
                onClick={() => setRejectingId(listing.id)}
                className="flex-1 flex items-center justify-center gap-1.5 bg-secondary text-muted-foreground text-xs font-semibold py-2 rounded-lg"
              >
                <X className="w-3.5 h-3.5" /> Reject
              </button>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

function CampaignPayouts() {
  const { data: activeCampaigns, isLoading } = trpc.campaigns.listActive.useQuery();
  const [selectedCampaignId, setSelectedCampaignId] = useState<number | null>(null);

  if (isLoading) return <p className="text-sm text-muted-foreground">Loading…</p>;
  if (!activeCampaigns || activeCampaigns.length === 0) {
    return <p className="text-sm text-muted-foreground">No active campaigns.</p>;
  }

  if (selectedCampaignId) {
    return <CampaignEntryList campaignId={selectedCampaignId} onBack={() => setSelectedCampaignId(null)} />;
  }

  return (
    <div className="space-y-3">
      {activeCampaigns.map((c) => (
        <button
          key={c.id}
          onClick={() => setSelectedCampaignId(c.id)}
          className="w-full text-left glass-card p-4 flex items-center justify-between"
        >
          <div>
            <p className="text-sm font-semibold text-foreground">{c.title}</p>
            <p className="text-xs text-muted-foreground">
              {c.winnersCount}/{c.maxWinners} slots claimed
            </p>
          </div>
          <span className="text-xs text-accent font-medium">View →</span>
        </button>
      ))}
    </div>
  );
}

function CampaignEntryList({ campaignId, onBack }: { campaignId: number; onBack: () => void }) {
  const utils = trpc.useUtils();
  const { data: entries, isLoading } = trpc.campaigns.adminListEntries.useQuery({ campaignId });
  const [payoutTxHash, setPayoutTxHash] = useState<Record<number, string>>({});

  const markPayout = trpc.campaigns.markPayout.useMutation({
    onSuccess: () => utils.campaigns.adminListEntries.invalidate({ campaignId }),
    onError: (err) => toast.error(err.message),
  });

  return (
    <div className="space-y-3">
      <button onClick={onBack} className="text-xs text-accent font-medium">
        ← Back to campaigns
      </button>
      {isLoading ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : !entries || entries.length === 0 ? (
        <p className="text-sm text-muted-foreground">No entries yet.</p>
      ) : (
        entries
          .filter((e) => e.slotNumber != null)
          .sort((a, b) => (a.slotNumber ?? 0) - (b.slotNumber ?? 0))
          .map((entry) => (
            <div key={entry.id} className="glass-card p-4 space-y-2">
              <div className="flex items-center justify-between">
                <p className="text-sm font-semibold text-foreground">Winner #{entry.slotNumber}</p>
                <span
                  className={`text-xs font-semibold px-2 py-0.5 rounded-full ${
                    entry.payoutStatus === 'paid' ? 'bg-accent/20 text-accent' : 'bg-secondary text-muted-foreground'
                  }`}
                >
                  {entry.payoutStatus}
                </span>
              </div>
              <p className="text-xs text-muted-foreground font-mono break-all">proof: {entry.proofTxHash}</p>
              {entry.payoutStatus === 'pending' && (
                <div className="flex gap-2">
                  <input
                    value={payoutTxHash[entry.id] ?? ''}
                    onChange={(e) => setPayoutTxHash((s) => ({ ...s, [entry.id]: e.target.value }))}
                    placeholder="Payout tx hash after sending reward"
                    className="flex-1 bg-secondary border border-border rounded-lg py-2 px-3 text-xs text-foreground outline-none focus:border-accent/50"
                  />
                  <button
                    onClick={() =>
                      markPayout.mutate({ entryId: entry.id, payoutTxHash: (payoutTxHash[entry.id] ?? '').trim() })
                    }
                    disabled={!payoutTxHash[entry.id]?.trim()}
                    className="bg-accent hover:bg-accent/90 disabled:opacity-40 text-accent-foreground text-xs font-semibold px-3 rounded-lg"
                  >
                    Mark Paid
                  </button>
                </div>
              )}
            </div>
          ))
      )}
    </div>
  );
}
