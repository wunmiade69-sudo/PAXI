import { Check, X, HelpCircle, ShieldCheck } from 'lucide-react';
import { trpc } from '@/lib/trpc';

interface PaxiShieldPanelProps {
  network: string;
  contractAddress?: string;
  /** Native coins (BNB, ETH, SOL, BTC) have no contract to check - always shown as safe. */
  isNative?: boolean;
}

/** Small top-of-review status line: 🟢 Safe Contract / 🟡 Unknown Contract / 🔴 High Risk. */
export function SecurityStatusBadge({ network, contractAddress, isNative }: PaxiShieldPanelProps) {
  const { data, isLoading } = trpc.security.checkContract.useQuery(
    { network, contractAddress: contractAddress ?? '' },
    { enabled: !isNative && !!contractAddress }
  );

  if (isNative) {
    return <StatusLine dot="🟢" label="Native Asset" className="text-emerald-400" />;
  }
  if (isLoading) {
    return <StatusLine dot="⚪" label="Checking contract…" className="text-muted-foreground" />;
  }
  if (!data || data.status === 'unknown') {
    return <StatusLine dot="🟡" label="Unknown Contract" className="text-amber-400" />;
  }
  if (data.status === 'high-risk') {
    return <StatusLine dot="🔴" label="High Risk" className="text-red-400" />;
  }
  return <StatusLine dot="🟢" label="Safe Contract" className="text-emerald-400" />;
}

function StatusLine({ dot, label, className }: { dot: string; label: string; className: string }) {
  return (
    <div className={`flex items-center gap-1.5 text-sm font-semibold ${className}`}>
      <span>{dot}</span>
      {label}
    </div>
  );
}

/** The expandable "PAXI Shield" checklist + score - the detailed view under the badge. */
export function PaxiShieldPanel({ network, contractAddress, isNative }: PaxiShieldPanelProps) {
  const { data, isLoading } = trpc.security.checkContract.useQuery(
    { network, contractAddress: contractAddress ?? '' },
    { enabled: !isNative && !!contractAddress }
  );

  if (isNative) return null;

  return (
    <div className="glass-card p-4 space-y-3">
      <p className="text-sm font-semibold text-foreground flex items-center gap-2">
        <ShieldCheck className="w-4 h-4 text-accent" />
        PAXI Shield
      </p>

      {isLoading ? (
        <p className="text-xs text-muted-foreground">Checking contract…</p>
      ) : !data || data.score == null ? (
        <p className="text-xs text-muted-foreground">
          No security data available for this token yet. That's not the same as "safe" - proceed carefully,
          especially with a brand-new or low-liquidity token.
        </p>
      ) : (
        <>
          <div className="space-y-1.5">
            <CheckRow label="Verified Contract" value={data.checks.verifiedContract} />
            <CheckRow label="Liquidity Locked" value={data.checks.liquidityLocked} />
            <CheckRow label="No Honeypot" value={data.checks.noHoneypot} />
            <CheckRow label="Ownership Renounced" value={data.checks.ownershipRenounced} />
            <CheckRow label="Low Rug Risk" value={data.checks.lowRugRisk} />
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-border">
            <div>
              <p className="text-xs text-muted-foreground">Safety Score</p>
              <p className="text-lg font-bold text-foreground">{data.score}/100</p>
            </div>
            <div className="text-right">
              <p className="text-xs text-muted-foreground">Risk Level</p>
              <p
                className={`text-lg font-bold ${
                  data.riskLevel === 'LOW' ? 'text-emerald-400' : data.riskLevel === 'MEDIUM' ? 'text-amber-400' : 'text-red-400'
                }`}
              >
                {data.riskLevel}
              </p>
            </div>
          </div>

          <p className="text-[11px] text-muted-foreground pt-1">
            Based on real on-chain data via GoPlus Security. This is a safety signal, not a guarantee - always do
            your own research.
          </p>
        </>
      )}
    </div>
  );
}

function CheckRow({ label, value }: { label: string; value: boolean | null }) {
  return (
    <div className="flex items-center justify-between text-sm">
      <span className="text-foreground/80">{label}</span>
      {value === true ? (
        <Check className="w-4 h-4 text-emerald-400" />
      ) : value === false ? (
        <X className="w-4 h-4 text-red-400" />
      ) : (
        <HelpCircle className="w-4 h-4 text-muted-foreground" />
      )}
    </div>
  );
}
