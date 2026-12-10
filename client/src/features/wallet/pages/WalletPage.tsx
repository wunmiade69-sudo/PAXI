import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { TopHeader } from "@/shared/layouts";
import { OnchainWalletPanel } from "../components/OnchainWalletPanel";
import {
  Card,
  CardContent,
  Button,
  Input,
  Badge,
  SkeletonLoader,
  EmptyState,
} from "@/shared/components/ui";
import { useAuthStore } from "@stores/authStore";
import { haptics } from "@/lib/telegram/telegramClient";
import { supabase } from "@/lib/supabase/supabaseClient";
import { formatBalance, formatUsd } from "@/shared/utils/balanceFormat";
import { useUsdtQuote } from '../hooks/useUsdtQuote';
import { UsdtRateNote } from '../components/UsdtRateNote';
import {
  getWithdrawalConfig,
  getMyWithdrawalRequests,
  requestWithdrawal,
  type WithdrawalConfig,
  type WithdrawalRequestRecord,
} from "../services/withdrawService";
import {
  getMyDeposits,
  getMyWalletTransactions,
  type DepositRecord,
  type WalletTransactionRecord,
} from "../services/walletHistoryService";
import { safeDepositVerificationMessage } from "../services/depositErrorMessages";
import { copyTextToClipboard } from "@/lib/clipboard";
import { getUserFacingError } from "@/shared/utils/getUserFacingError";
import {
  collectionReadStatus,
  emptyReadState,
  type ReadState,
} from "@/shared/state/uiState";

// PAXI Telegram-native dark console: compact values, clear BSC verification state,
// and server-authoritative balances, deposits, withdrawals, and ledger entries.

const PAXI_LAUNCH_REFERENCE_USD = 0.008;

const WITHDRAWAL_STATUS_BADGE: Record<
  WithdrawalRequestRecord["status"],
  { variant: any; label: string }
> = {
  pending: { variant: "warning", label: "⏳ Pending review" },
  approved: { variant: "info", label: "👍 Approved" },
  processing: { variant: "info", label: "⚙️ Processing" },
  completed: { variant: "success", label: "✅ Sent" },
  rejected: { variant: "danger", label: "❌ Rejected" },
  cancelled: { variant: "default", label: "🚫 Cancelled" },
};

const DEPOSIT_STATUS_BADGE: Record<string, { variant: any; label: string }> = {
  awaiting_confirmations: {
    variant: "warning",
    label: "⏳ Awaiting confirmations",
  },
  pending: { variant: "warning", label: "⏳ Pending admin review" },
  verifying: { variant: "info", label: "🔎 Verifying" },
  confirmed: { variant: "success", label: "✅ Confirmed" },
  approved: { variant: "success", label: "✅ Approved & credited" },
  failed: { variant: "danger", label: "❌ Failed" },
  rejected: { variant: "danger", label: "❌ Rejected" },
  duplicate: { variant: "default", label: "↩ Already submitted" },
};

function depositReviewStatus(deposit: DepositRecord): string {
  return deposit.reviewStatus ?? deposit.status;
}

function depositReviewDescription(deposit: DepositRecord): string | null {
  switch (depositReviewStatus(deposit)) {
    case "awaiting_confirmations":
      return "Waiting for the required BSC confirmations. Your balance has not changed.";
    case "pending":
      return "BSC deposit found and waiting for approval. Your balance has not changed.";
    case "approved":
      return "Approved and added to your USDT balance.";
    case "rejected":
      return (
        deposit.rejectionReason ||
        "This deposit was rejected. Your balance has not changed."
      );
    case "duplicate":
      return "This BSC transaction was already submitted. Your balance has not changed.";
    default:
      return null;
  }
}

const BSC_TX_HASH_PATTERN = /^0x[a-fA-F0-9]{64}$/;
const BSC_DEPOSIT_AMOUNT_PATTERN = /^(?:0|[1-9]\d{0,5})(?:\.\d{1,2})?$/;

type BscDepositClaim = {
  id: string;
  requestedAmount: string;
  expectedAmount: string;
  status: "open" | "matched" | "expired" | "cancelled";
  issuedAt: string;
  expiresAt: string;
  matchedTxHash: string | null;
};

type WithdrawalSnapshot = {
  config: WithdrawalConfig | null;
  history: WithdrawalRequestRecord[];
};

type WalletHistorySnapshot = {
  transactions: WalletTransactionRecord[];
  deposits: DepositRecord[];
};

async function readDepositVerificationError(error: unknown): Promise<string> {
  const candidate = error as { context?: unknown } | null;
  const response = candidate?.context;

  if (response instanceof Response) {
    const body = (await response
      .clone()
      .json()
      .catch(() => null)) as { code?: unknown } | null;
    return safeDepositVerificationMessage(body?.code);
  }

  return safeDepositVerificationMessage(null);
}

function walletCurrencyLabel(currency: string) {
  if (currency === "points") return "PTS";
  if (currency === "tokens") return "PAXI";
  return currency.toUpperCase();
}

function walletAmount(value: number, currency: string) {
  return formatBalance(value, currency === "points" ? 0 : 4);
}

function toBscExplorerUrl(
  txHash: string | null | undefined,
  network: string
): string | null {
  if (
    !txHash ||
    !/^0x[a-fA-F0-9]{64}$/.test(txHash) ||
    !/(bsc|bep[ -]?20|bnb smart chain)/i.test(network)
  )
    return null;
  return `https://bscscan.com/tx/${txHash}`;
}

export const WalletPage: React.FC = () => {
  const navigate = useNavigate();
  const bootstrap = useAuthStore(s => s.bootstrap);
  const refreshBootstrap = useAuthStore(s => s.refreshBootstrap);
  const [activeTab, setActiveTab] = useState<
    "overview" | "deposit" | "withdraw" | "swap" | "history"
  >("overview");
  const [txHash, setTxHash] = useState("");
  const [copyMessage, setCopyMessage] = useState<string | null>(null);
  const [isVerifying, setIsVerifying] = useState(false);
  const [verifyMessage, setVerifyMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [bscDepositInfo, setBscDepositInfo] = useState<{
    recipient: string;
    confirmationsRequired: number;
  } | null>(null);
  const [isLoadingBscDepositInfo, setIsLoadingBscDepositInfo] = useState(true);
  const [bscDepositInfoError, setBscDepositInfoError] = useState<string | null>(
    null
  );
  const [depositClaimAmount, setDepositClaimAmount] = useState("");
  const [isCreatingBscDepositClaim, setIsCreatingBscDepositClaim] =
    useState(false);
  const [depositClaimMessage, setDepositClaimMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const [withdrawAmount, setWithdrawAmount] = useState("");
  const [withdrawAddress, setWithdrawAddress] = useState("");
  const [withdrawConfig, setWithdrawConfig] = useState<WithdrawalConfig | null>(
    null
  );
  const [withdrawHistory, setWithdrawHistory] = useState<
    WithdrawalRequestRecord[]
  >([]);
  const [isWithdrawing, setIsWithdrawing] = useState(false);
  const [withdrawMessage, setWithdrawMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [withdrawReadState, setWithdrawReadState] = useState<
    ReadState<WithdrawalSnapshot>
  >(() => emptyReadState<WithdrawalSnapshot>());
  const [walletTransactions, setWalletTransactions] = useState<
    WalletTransactionRecord[]
  >([]);
  const [depositHistory, setDepositHistory] = useState<DepositRecord[]>([]);
  const [historyReadState, setHistoryReadState] = useState<
    ReadState<WalletHistorySnapshot>
  >(() => emptyReadState<WalletHistorySnapshot>());
  const [depositClaimReadState, setDepositClaimReadState] = useState<
    ReadState<BscDepositClaim | null>
  >(() => emptyReadState<BscDepositClaim | null>());
  const [historyQuery, setHistoryQuery] = useState("");
  const [historyDirectionFilter, setHistoryDirectionFilter] = useState<
    "all" | WalletTransactionRecord["direction"]
  >("all");
  const [historyCurrencyFilter, setHistoryCurrencyFilter] = useState("all");
  const [historyPeriodFilter, setHistoryPeriodFilter] = useState<
    "all" | "7d" | "30d"
  >("all");
  const [depositStatusFilter, setDepositStatusFilter] = useState("all");

  const loadWithdrawalInfo = useCallback(async (): Promise<boolean> => {
    setWithdrawReadState(previous => ({
      ...previous,
      status: previous.data === null ? "loading" : "refreshing",
      error: null,
    }));

    try {
      const [config, history] = await Promise.all([
        getWithdrawalConfig("usdt"),
        getMyWithdrawalRequests(),
      ]);
      setWithdrawConfig(config);
      setWithdrawHistory(history);
      setWithdrawReadState({
        status: "ready",
        data: { config, history },
        error: null,
        lastUpdatedAt: Date.now(),
      });
      return true;
    } catch (error) {
      console.error("Failed to load withdrawal info", error);
      setWithdrawReadState(previous => ({
        ...previous,
        status: "unavailable",
        error: getUserFacingError(
          error,
          "Withdrawal information is temporarily unavailable. Please try again shortly."
        ),
      }));
      return false;
    }
  }, []);

  useEffect(() => {
    void loadWithdrawalInfo();
  }, [loadWithdrawalInfo]);

  const loadWalletHistory = useCallback(async (): Promise<boolean> => {
    setHistoryReadState(previous => ({
      ...previous,
      status: previous.data === null ? "loading" : "refreshing",
      error: null,
    }));

    try {
      const [transactions, deposits] = await Promise.all([
        getMyWalletTransactions(),
        getMyDeposits(),
      ]);
      setWalletTransactions(transactions);
      setDepositHistory(deposits);
      setHistoryReadState({
        status: collectionReadStatus([...transactions, ...deposits]),
        data: { transactions, deposits },
        error: null,
        lastUpdatedAt: Date.now(),
      });
      return true;
    } catch (error) {
      console.error("Failed to load wallet history", error);
      setHistoryReadState(previous => ({
        ...previous,
        status: "unavailable",
        error: getUserFacingError(
          error,
          "Transaction history could not be loaded right now."
        ),
      }));
      return false;
    }
  }, []);

  useEffect(() => {
    void loadWalletHistory();
  }, [loadWalletHistory]);

  useEffect(() => {
    let isMounted = true;
    if (!bootstrap)
      return () => {
        isMounted = false;
      };

    (async () => {
      setIsLoadingBscDepositInfo(true);
      setBscDepositInfoError(null);
      try {
        const { data, error } = await supabase.functions.invoke(
          "bsc-deposit-info",
          { body: {} }
        );
        if (
          error ||
          typeof data?.recipient !== "string" ||
          !/^0x[a-fA-F0-9]{40}$/.test(data.recipient) ||
          !Number.isInteger(data.confirmationsRequired) ||
          data.confirmationsRequired < 1
        ) {
          throw error ?? new Error("BSC deposit information is unavailable");
        }
        if (isMounted)
          setBscDepositInfo({
            recipient: String(data.recipient),
            confirmationsRequired: Number(data.confirmationsRequired),
          });
      } catch (error) {
        console.error(
          "Could not load the BSC deposit details",
          error
        );
        if (isMounted)
          setBscDepositInfoError(
            "The BSC deposit address is temporarily unavailable. Do not send funds until it is shown again."
          );
      } finally {
        if (isMounted) setIsLoadingBscDepositInfo(false);
      }
    })();

    return () => {
      isMounted = false;
    };
  }, [bootstrap]);

  const loadBscDepositClaim = useCallback(async () => {
    if (!bootstrap) return;
    setDepositClaimReadState(previous => ({
      ...previous,
      status: previous.data === null ? "loading" : "refreshing",
      error: null,
    }));
    try {
      const { data, error } = await supabase.functions.invoke(
        "bsc-deposit-claim",
        { body: { action: "get" } }
      );
      if (error || data?.error) throw error ?? new Error(String(data?.error));
      const claim = (data?.claim ?? null) as BscDepositClaim | null;
      setDepositClaimReadState({
        status: claim ? "ready" : "empty",
        data: claim,
        error: null,
        lastUpdatedAt: Date.now(),
      });
    } catch (error) {
      console.error("Failed to load BSC deposit claim", error);
      setDepositClaimReadState(previous => ({
        ...previous,
        status: "unavailable",
        error: getUserFacingError(
          error,
          "Your exact BSC deposit amount could not be loaded. Please try again shortly."
        ),
      }));
      setDepositClaimMessage({
        type: "error",
        text: "Your exact BSC deposit amount could not be loaded. Please try again shortly.",
      });
    }
  }, [bootstrap]);

  useEffect(() => {
    void loadBscDepositClaim();
  }, [loadBscDepositClaim]);

  const bscDepositClaim = depositClaimReadState.data;
  const historyLoading =
    historyReadState.status === "loading" && historyReadState.data === null;
  const historyUnavailable = historyReadState.status === "unavailable";
  const withdrawLoading =
    withdrawReadState.status === "loading" && withdrawReadState.data === null;
  const withdrawUnavailable = withdrawReadState.status === "unavailable";

  const availableTransactionCurrencies = useMemo(
    () =>
      Array.from(
        new Set(walletTransactions.map(transaction => transaction.currency))
      ).sort(),
    [walletTransactions]
  );

  const filteredWalletTransactions = useMemo(() => {
    const query = historyQuery.trim().toLowerCase();
    const minimumDate =
      historyPeriodFilter === "7d"
        ? Date.now() - 7 * 24 * 60 * 60 * 1000
        : historyPeriodFilter === "30d"
          ? Date.now() - 30 * 24 * 60 * 60 * 1000
          : null;

    return walletTransactions.filter(transaction => {
      const matchesQuery =
        !query ||
        `${transaction.description ?? ""} ${transaction.referenceType} ${transaction.currency}`
          .toLowerCase()
          .includes(query);
      const matchesDirection =
        historyDirectionFilter === "all" ||
        transaction.direction === historyDirectionFilter;
      const matchesCurrency =
        historyCurrencyFilter === "all" ||
        transaction.currency === historyCurrencyFilter;
      const matchesPeriod =
        minimumDate === null ||
        new Date(transaction.createdAt).getTime() >= minimumDate;
      return (
        matchesQuery && matchesDirection && matchesCurrency && matchesPeriod
      );
    });
  }, [
    historyCurrencyFilter,
    historyDirectionFilter,
    historyPeriodFilter,
    historyQuery,
    walletTransactions,
  ]);

  const filteredDeposits = useMemo(
    () =>
      depositStatusFilter === "all"
        ? depositHistory
        : depositHistory.filter(
            deposit => depositReviewStatus(deposit) === depositStatusFilter
          ),
    [depositHistory, depositStatusFilter]
  );

  const availableDepositStatuses = useMemo(
    () =>
      Array.from(
        new Set(depositHistory.map(deposit => depositReviewStatus(deposit)))
      ).sort(),
    [depositHistory]
  );

  const handleWithdraw = async () => {
    const amount = parseFloat(withdrawAmount);
    if (!amount || amount <= 0) {
      setWithdrawMessage({ type: "error", text: "Enter a valid amount." });
      return;
    }
    if (!withdrawAddress.trim()) {
      setWithdrawMessage({
        type: "error",
        text: "Enter a destination address.",
      });
      return;
    }
    if (withdrawConfig) {
      const utcToday = new Date().toISOString().slice(0, 10);
      const requestsToday = withdrawHistory.filter(
        request =>
          request.requestedAt.slice(0, 10) === utcToday &&
          !["rejected", "cancelled"].includes(request.status)
      ).length;
      if (
        withdrawConfig.requestLimit !== null &&
        requestsToday >= withdrawConfig.requestLimit
      ) {
        setWithdrawMessage({
          type: "error",
          text: `You have reached the daily withdrawal request limit of ${withdrawConfig.requestLimit}.`,
        });
        return;
      }
      if (amount < withdrawConfig.minAmount) {
        setWithdrawMessage({
          type: "error",
          text: `Minimum withdrawal is $${withdrawConfig.minAmount.toFixed(2)}.`,
        });
        return;
      }
      if (
        withdrawConfig.maxAmount !== null &&
        amount > withdrawConfig.maxAmount
      ) {
        setWithdrawMessage({
          type: "error",
          text: `Maximum withdrawal is $${withdrawConfig.maxAmount.toFixed(2)}.`,
        });
        return;
      }
    }

    setIsWithdrawing(true);
    setWithdrawMessage(null);
    haptics.impact("medium");
    try {
      await requestWithdrawal({
        currency: "usdt",
        amount,
        destinationAddress: withdrawAddress.trim(),
      });
      setWithdrawMessage({
        type: "success",
        text: "Withdrawal requested — an admin will review and send it manually.",
      });
      setWithdrawAmount("");
      setWithdrawAddress("");
      try {
        const [history] = await Promise.all([getMyWithdrawalRequests(), refreshBootstrap()]);
        setWithdrawHistory(history);
      } catch {
        setWithdrawMessage({ type: "success", text: "Withdrawal request confirmed. History or balance is still updating; do not submit again to refresh it." });
      }
      haptics.notification("success");
    } catch (err: any) {
      setWithdrawMessage({
        type: "error",
        text: err.message || "Failed to submit withdrawal request.",
      });
      haptics.notification("error");
    } finally {
      setIsWithdrawing(false);
    }
  };

  const withdrawFeePreview = (() => {
    const amount = parseFloat(withdrawAmount);
    if (!withdrawConfig || !amount || amount <= 0) return null;
    const fee =
      amount * (withdrawConfig.feePercentage / 100) + withdrawConfig.feeFlat;
    return { fee, net: amount - fee };
  })();

  const { quote: usdtQuote, loading: quoteLoading } = useUsdtQuote();

  if (!bootstrap) {
    return (
      <div className="min-h-screen bg-ink pb-24">
        <TopHeader title="Wallet" showBack onBack={() => navigate("/")} />
        <main className="mx-auto max-w-2xl px-4 py-6 space-y-4">
          <SkeletonLoader count={3} variant="card" height="h-32" />
        </main>
      </div>
    );
  }

  const handleCopy = async (text: string) => {
    try {
      await copyTextToClipboard(text);
      setCopyMessage("Copied to clipboard.");
      haptics.notification("success");
    } catch {
      setCopyMessage("Copy is unavailable here. Select and copy the displayed value manually.");
      haptics.notification("warning");
    }
  };

  const walletUsdt = Number(bootstrap.wallet.balanceUsdt) || 0;
  const walletPaxi = Number(bootstrap.wallet.balanceTokens) || 0;
  const walletPoints = Number(bootstrap.wallet.balancePoints) || 0;

  const handleVerifyDeposit = async () => {
    const normalizedTxHash = txHash.trim();
    if (
      !bscDepositClaim ||
      bscDepositClaim.status !== "open" ||
      new Date(bscDepositClaim.expiresAt).getTime() <= Date.now()
    ) {
      setVerifyMessage({
        type: "error",
        text: safeDepositVerificationMessage("claim_required"),
      });
      haptics.impact("heavy");
      return;
    }
    if (!BSC_TX_HASH_PATTERN.test(normalizedTxHash)) {
      setVerifyMessage({
        type: "error",
        text: safeDepositVerificationMessage("invalid_hash"),
      });
      haptics.impact("heavy");
      return;
    }

    setIsVerifying(true);
    setVerifyMessage(null);
    haptics.impact("medium");

    try {
      const { data, error } = await supabase.functions.invoke(
        "verify-deposit",
        {
          body: { txHash: normalizedTxHash, claimId: bscDepositClaim.id },
        }
      );

      if (error) {
        setVerifyMessage({
          type: "error",
          text: await readDepositVerificationError(error),
        });
        haptics.notification("error");
        return;
      }

      if (data?.error) {
        setVerifyMessage({
          type: "error",
          text: safeDepositVerificationMessage(data.code),
        });
        haptics.notification("error");
        return;
      }

      if (data?.success !== true || typeof data.message !== "string") {
        throw new Error("Deposit status could not be confirmed.");
      }
      setVerifyMessage({ type: "success", text: data.message });
      setTxHash("");
      try {
        const [transactions, deposits] = await Promise.all([getMyWalletTransactions(), getMyDeposits(), refreshBootstrap()]);
        setWalletTransactions(transactions);
        setDepositHistory(deposits);
        await loadBscDepositClaim();
      } catch {
        setVerifyMessage({ type: "success", text: `${data.message} History or balance is still updating. Check again before resubmitting.` });
      }
      haptics.notification("success");
    } catch (err: any) {
      console.error("Verification error:", err);
      setVerifyMessage({
        type: "error",
        text: await readDepositVerificationError(err),
      });
      haptics.notification("error");
    } finally {
      setIsVerifying(false);
    }
  };

  const handleCreateBscDepositClaim = async () => {
    const requestedAmount = depositClaimAmount.trim();
    if (
      !BSC_DEPOSIT_AMOUNT_PATTERN.test(requestedAmount) ||
      Number(requestedAmount) <= 0
    ) {
      setDepositClaimMessage({
        type: "error",
        text: "Enter a positive USDT amount with no more than two decimal places.",
      });
      haptics.impact("heavy");
      return;
    }

    setIsCreatingBscDepositClaim(true);
    setDepositClaimMessage(null);
    haptics.impact("medium");
    try {
      const { data, error } = await supabase.functions.invoke(
        "bsc-deposit-claim",
        {
          body: { action: "create", requestedAmount },
        }
      );
      if (error || data?.error || !data?.claim)
        throw (
          error ??
          new Error(String(data?.error ?? "BSC deposit claim unavailable"))
      );
      const claim = data.claim as BscDepositClaim;
      setDepositClaimReadState({
        status: "ready",
        data: claim,
        error: null,
        lastUpdatedAt: Date.now(),
      });
      setDepositClaimAmount("");
      setDepositClaimMessage({
        type: "success",
        text: `Send exactly ${claim.expectedAmount} USDT (BEP20) before ${new Date(claim.expiresAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}.`,
      });
      haptics.notification("success");
    } catch (error) {
      console.error("Failed to create BSC deposit claim", error);
      setDepositClaimMessage({
        type: "error",
        text: "Your exact BSC deposit amount could not be created. Please try again shortly.",
      });
      haptics.notification("error");
    } finally {
      setIsCreatingBscDepositClaim(false);
    }
  };

  return (
    <div className="min-h-screen bg-ink pb-24">
      <TopHeader title="Wallet" showBack onBack={() => navigate("/")} />

      <main className="relative mx-auto max-w-2xl overflow-hidden px-4 py-6 space-y-6">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute right-[-5rem] top-[-4rem] h-48 w-48 rounded-full bg-violet/10 blur-3xl"
        />
        <section className="relative overflow-hidden rounded-[1.35rem] border border-white/8 bg-surface/70 px-4 py-4 shadow-[0_18px_44px_rgba(3,2,12,0.18)]">
          <div
            aria-hidden="true"
            className="absolute inset-y-0 left-0 w-1 bg-gradient-to-b from-blue-400 via-gold to-violet"
          />
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0 pl-2">
              <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-gold/85">
                Your wallet
              </p>
              <h1 className="mt-1 text-xl font-bold tracking-tight text-paper">
                Wallet
              </h1>
              <p className="mt-1 text-xs leading-relaxed text-mist">
                Balances, deposits, withdrawals, and activity in one place.
              </p>
            </div>
            <div className="shrink-0 rounded-full border border-success/20 bg-success/10 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.12em] text-success">
              Account snapshot
            </div>
          </div>
        </section>
        {copyMessage && <p role="status" className="text-xs text-mist">{copyMessage}</p>}
        {/* Tab Navigation */}
        <div className="flex rounded-2xl border border-white/8 bg-surface/90 p-1.5 shadow-[0_14px_28px_rgba(3,2,12,0.14)]">
          {(["overview", "deposit", "withdraw", "swap"] as const).map(tab => (
            <button
              key={tab}
              onClick={() => {
                setActiveTab(tab);
                haptics.selection();
              }}
              className={`flex-1 rounded-xl py-2.5 text-[11px] font-bold uppercase tracking-[0.06em] transition-all ${
                activeTab === tab
                  ? "bg-gradient-to-r from-gold via-[#f6c850] to-gold text-ink shadow-[0_8px_18px_rgba(232,181,52,0.22)]"
                  : "text-mist hover:bg-white/[0.035] hover:text-paper"
              }`}
            >
              {tab.charAt(0).toUpperCase() + tab.slice(1)}
            </button>
          ))}
        </div>

        <details className="rounded-2xl border border-white/8 bg-surface/70 px-4 py-3 text-sm">
          <summary className="cursor-pointer list-none font-semibold text-paper">Wallet Guide <span className="float-right text-gold">＋</span></summary>
          <div className="mt-3 space-y-2 text-xs leading-5 text-mist">
            <p><strong className="text-paper">Deposits:</strong> use BNB Smart Chain (BEP-20) USDT and the address shown in the Deposit tab. Match the exact amount requested.</p>
            <p><strong className="text-paper">Withdrawals:</strong> review the currently configured minimum, fees, and request limits in the Withdraw tab before submitting. Final amounts are determined by the server.</p>
            <p><strong className="text-paper">Balances:</strong> Points and PAXI are shown separately from your USDT balance. A public Points-to-PAXI rate will be announced later.</p>
          </div>
        </details>

        {activeTab === "overview" && (
          <div className="space-y-4">
            <OnchainWalletPanel />
            <Card
              variant="gradient"
              padding="lg"
              className="relative overflow-hidden border border-gold/20 shadow-[0_22px_54px_rgba(3,2,12,0.28)]"
            >
              <div
                aria-hidden="true"
                className="absolute -right-12 -top-14 h-44 w-44 rounded-full border border-gold/15 bg-gold/[0.035]"
              />
              <div
                aria-hidden="true"
                className="absolute right-4 top-4 h-24 w-24 rounded-full border border-violet/15 bg-violet/[0.06]"
              />
              <CardContent className="relative space-y-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-paper/65">
                      Account balance · USDT
                    </p>
                    <p className="mt-1 text-4xl font-bold tracking-tight tabular-nums text-paper">
                      {formatBalance(walletUsdt, 2)} <span className="text-base">USDT</span>
                    </p>
                    <p className="mt-1 text-xs text-paper/55">
                      {usdtQuote ? `≈ ${formatUsd(walletUsdt * usdtQuote.usdPerUsdt)} USD estimated value` : 'USD estimate unavailable'}
                    </p>
                  </div>
                  <span className="rounded-full border border-gold/25 bg-gold/10 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.12em] text-gold">
                    USDT balance
                  </span>
                </div>
                <UsdtRateNote quote={usdtQuote} loading={quoteLoading} />
                <div className="grid grid-cols-2 gap-4 border-t border-gold/10 pt-4">
                  <div className="rounded-xl border border-white/[0.06] bg-ink/25 px-3 py-2.5">
                    <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-paper/55">
                      PAXI Tokens
                    </p>
                    <p className="mt-1 text-xl font-bold tabular-nums text-violet">
                      {formatBalance(walletPaxi, 4)}
                    </p>
                    <p className="mt-1 text-[10px] font-medium text-violet/80">
                      Launch ref. ${PAXI_LAUNCH_REFERENCE_USD.toFixed(3)} / PAXI
                    </p>
                  </div>
                  <div className="rounded-xl border border-white/[0.06] bg-ink/25 px-3 py-2.5">
                    <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-paper/55">
                      Points
                    </p>
                    <p className="mt-1 text-xl font-bold tabular-nums text-gold">
                      {formatBalance(walletPoints, 0)}
                    </p>
                    <p className="mt-1 text-[10px] font-medium text-paper/45">
                      Points conversion coming soon
                    </p>
                  </div>
                </div>
                <div className="rounded-xl border border-blue-400/15 bg-blue-400/[0.055] px-3 py-2.5 text-xs leading-5 text-paper/70">
                  <span className="font-semibold text-blue-300">
                    Launch reference only:
                  </span>{" "}
                  PAXI is displayed at ${PAXI_LAUNCH_REFERENCE_USD.toFixed(3)}{" "}
                  per token for planning. It is not included in the USDT
                  portfolio total, and Points have no public PAXI conversion
                  until a conversion rate is announced.
                </div>
                <div className="grid grid-cols-4 gap-2 border-t border-gold/10 pt-3">
                  {(
                    [
                      { id: "deposit", label: "Deposit", icon: "⬇️" },
                      { id: "withdraw", label: "Withdraw", icon: "⬆️" },
                      { id: "swap", label: "Swap", icon: "🔄" },
                      { id: "history", label: "History", icon: "🕐" },
                    ] as const
                  ).map(action => (
                    <button
                      key={action.id}
                      onClick={() => {
                        haptics.selection();
                        setActiveTab(action.id as typeof activeTab);
                      }}
                      className="flex flex-col items-center gap-1.5 rounded-xl border border-white/[0.055] bg-ink/20 py-2.5 text-center transition-colors duration-150 hover:border-gold/25 hover:bg-ink/45 active:scale-[0.98]"
                    >
                      <span className="text-xl">{action.icon}</span>
                      <span className="text-[11px] font-medium text-paper/70">
                        {action.label}
                      </span>
                    </button>
                  ))}
                </div>
              </CardContent>
            </Card>

            <div className="mt-6 flex items-center justify-between gap-3">
              <h3 className="text-lg font-bold text-paper">
                Recent Transactions
              </h3>
              <button
                type="button"
                onClick={() => setActiveTab("history")}
                className="text-xs font-semibold text-gold transition-colors hover:text-paper"
              >
                View all
              </button>
            </div>
            {historyLoading ? (
              <SkeletonLoader count={3} variant="card" height="h-16" />
            ) : historyUnavailable && historyReadState.data === null ? (
              <div className="rounded-xl border border-danger/30 bg-danger/10 p-4 text-sm text-danger" role="alert">
                <p>{historyReadState.error ?? "Transaction history is temporarily unavailable."}</p>
                <Button
                  variant="secondary"
                  size="sm"
                  className="mt-3"
                  onClick={() => void loadWalletHistory()}
                >
                  Try again
                </Button>
              </div>
            ) : walletTransactions.length === 0 ? (
              <EmptyState
                title="No transactions yet"
                description="Deposits, withdrawals, and game activity will appear here."
                icon="💸"
              />
            ) : (
              <div className="space-y-2">
                {walletTransactions.slice(0, 5).map(transaction => {
                  const isCredit = transaction.direction === "credit";
                  return (
                    <Card key={transaction.id} variant="default" padding="sm">
                      <CardContent className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-paper">
                            {transaction.description ||
                              transaction.referenceType.replace(/_/g, " ")}
                          </p>
                          <p className="mt-0.5 text-[11px] text-mist">
                            {new Date(transaction.createdAt).toLocaleString()}
                          </p>
                        </div>
                        <p
                          className={`shrink-0 text-sm font-bold tabular-nums ${isCredit ? "text-success" : "text-danger"}`}
                        >
                          {isCredit ? "+" : "−"}
                          {walletAmount(
                            transaction.amount,
                            transaction.currency
                          )}{" "}
                          {walletCurrencyLabel(transaction.currency)}
                        </p>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {activeTab === "deposit" && (
          <div className="space-y-6">
            <Card variant="default" padding="md">
              <CardContent className="space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <h3 className="font-bold text-paper">
                      USDT Deposit (BEP20)
                    </h3>
                    <span
                      title="BSC only: use the BNB Smart Chain BEP20 USDT contract. Other networks and tokens cannot be credited."
                      aria-label="BSC-only deposit help"
                      className="inline-flex h-5 w-5 cursor-help items-center justify-center rounded-full border border-white/15 text-[11px] font-bold text-mist"
                    >
                      ?
                    </span>
                  </div>
                  <span
                    title="Only BNB Smart Chain (BSC) deposits are supported."
                    className="px-2 py-1 text-[10px] font-bold bg-gold/20 text-gold rounded uppercase tracking-wider"
                  >
                    BSC Network
                  </span>
                </div>
                <p className="text-sm text-mist">
                  Send USDT (BEP20) to the deposit address below. After{" "}
                  {bscDepositInfo?.confirmationsRequired ?? "the required"} BSC
                  confirmations, your deposit enters administrator review; your
                  balance updates only after approval.
                </p>

                <div className="p-4 bg-ink rounded-xl border border-white/5 space-y-2">
                  <p className="text-xs text-mist uppercase font-semibold">
                    Deposit address
                  </p>
                  {isLoadingBscDepositInfo ? (
                    <SkeletonLoader count={1} variant="text" height="h-8" />
                  ) : bscDepositInfo ? (
                    <div className="flex items-center gap-3">
                      <p className="flex-1 font-mono text-sm text-paper break-all">
                        {bscDepositInfo.recipient}
                      </p>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => handleCopy(bscDepositInfo.recipient)}
                      >
                        Copy
                      </Button>
                    </div>
                  ) : (
                    <p className="text-sm leading-5 text-danger">
                      {bscDepositInfoError}
                    </p>
                  )}
                </div>

                <div className="space-y-4 pt-4 border-t border-white/10">
                  <div>
                    <div className="flex items-center gap-2">
                      <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-gold">
                        Step 1 · Reserve exact amount
                      </p>
                      <span
                        title="Use the exact amount shown for this deposit before the timer ends."
                        aria-label="Exact amount claim help"
                        className="inline-flex h-4 w-4 cursor-help items-center justify-center rounded-full border border-gold/30 text-[10px] font-bold text-gold"
                      >
                        ?
                      </span>
                    </div>
                    <h4 className="mt-1 text-sm font-bold text-paper">
                      Create your BSC deposit claim
                    </h4>
                    <p className="mt-1 text-xs leading-5 text-mist">
                      Enter the USDT amount you intend to deposit. PAXI reserves
                      a short-lived exact amount for this account before you
                      send funds.
                    </p>
                  </div>
                  {depositClaimReadState.status === "loading" &&
                  depositClaimReadState.data === null ? (
                    <SkeletonLoader count={1} variant="card" height="h-20" />
                  ) : depositClaimReadState.status === "unavailable" &&
                    !bscDepositClaim ? (
                    <div className="rounded-xl border border-danger/25 bg-danger/5 p-3" role="alert">
                      <p className="text-xs leading-5 text-mist">
                        {depositClaimReadState.error ??
                          "Your exact BSC deposit amount could not be loaded."}
                      </p>
                      <Button
                        variant="secondary"
                        size="sm"
                        className="mt-3"
                        onClick={() => void loadBscDepositClaim()}
                      >
                        Try again
                      </Button>
                    </div>
                  ) : bscDepositClaim?.status === "open" &&
                    new Date(bscDepositClaim.expiresAt).getTime() >
                      Date.now() ? (
                    <div
                      className="rounded-xl border border-gold/25 bg-gold/[0.07] p-3"
                      aria-live="polite"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-gold/85">
                            Send exactly
                          </p>
                          <p className="mt-1 break-all font-mono text-lg font-bold tabular-nums text-paper">
                            {bscDepositClaim.expectedAmount} USDT
                          </p>
                          <p className="mt-1 text-[11px] leading-4 text-mist">
                            Claim {bscDepositClaim.id.slice(0, 8).toUpperCase()}{" "}
                            · expires{" "}
                            {new Date(
                              bscDepositClaim.expiresAt
                            ).toLocaleTimeString([], {
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </p>
                        </div>
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() =>
                            handleCopy(bscDepositClaim.expectedAmount)
                          }
                        >
                          Copy
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex gap-2">
                      <Input
                        inputMode="decimal"
                        placeholder="Amount in USDT, e.g. 10.00"
                        value={depositClaimAmount}
                        onChange={event =>
                          setDepositClaimAmount(event.target.value)
                        }
                        disabled={isCreatingBscDepositClaim || !bscDepositInfo}
                        aria-describedby="bsc-claim-status"
                      />
                      <Button
                        variant="secondary"
                        onClick={handleCreateBscDepositClaim}
                        isLoading={isCreatingBscDepositClaim}
                        disabled={isCreatingBscDepositClaim || !bscDepositInfo}
                      >
                        Reserve
                      </Button>
                    </div>
                  )}
                  <div id="bsc-claim-status" aria-live="polite">
                    {depositClaimMessage && (
                      <p
                        className={`text-xs leading-5 ${depositClaimMessage.type === "success" ? "text-success" : "text-danger"}`}
                      >
                        {depositClaimMessage.text}
                      </p>
                    )}
                  </div>

                  <div className="border-t border-white/10 pt-4">
                    <div className="flex items-center gap-2">
                      <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-gold">
                        Step 2 · Verify your BSC hash
                      </p>
                      <span
                        title="Verification checks the BSC receipt, success status, confirmations, USDT contract, receiving address, exact amount, and replay history."
                        aria-label="BSC verification checks help"
                        className="inline-flex h-4 w-4 cursor-help items-center justify-center rounded-full border border-gold/30 text-[10px] font-bold text-gold"
                      >
                        ?
                      </span>
                    </div>
                    <h4 className="mt-1 text-sm font-bold text-paper">
                      Already deposited?
                    </h4>
                    <p className="mt-1 text-xs leading-5 text-mist">
                      After sending the reserved exact amount, paste the BSC
                      transaction hash. A different amount or expired claim is
                      rejected before review.
                    </p>
                  </div>
                  <Input
                    placeholder="Enter BSC Transaction Hash (0x...)"
                    value={txHash}
                    onChange={e => setTxHash(e.target.value)}
                    disabled={isVerifying || !bscDepositClaim}
                    aria-describedby="bsc-verification-status"
                  />
                  <div id="bsc-verification-status" aria-live="polite">
                    {isVerifying ? (
                      <div
                        className="rounded-xl border border-blue/25 bg-blue/10 px-3 py-2.5 text-xs leading-5 text-blue"
                        role="status"
                      >
                        <p className="font-semibold text-paper">
                          Checking your BSC transaction…
                        </p>
                        <p className="mt-0.5 text-mist">
                          We are validating the hash, receiving address, USDT
                          transfer, and network confirmations. Keep this screen
                          open.
                        </p>
                      </div>
                    ) : verifyMessage ? (
                      <div
                        className={`rounded-xl border px-3 py-2.5 text-xs leading-5 ${verifyMessage.type === "success" ? "border-success/25 bg-success/10 text-success" : "border-danger/25 bg-danger/10 text-danger"}`}
                        role={
                          verifyMessage.type === "error" ? "alert" : "status"
                        }
                      >
                        <p className="font-semibold">
                          {verifyMessage.type === "success"
                            ? "BSC verification update"
                            : "BSC verification could not continue"}
                        </p>
                        <p className="mt-0.5 text-paper/80">
                          {verifyMessage.text}
                        </p>
                      </div>
                    ) : (
                      <p className="text-[11px] leading-4 text-mist">
                        This verifies an existing BSC transaction; it does not
                        connect or control your external wallet.
                      </p>
                    )}
                  </div>
                  <Button
                    variant="primary"
                    fullWidth
                    onClick={handleVerifyDeposit}
                    isLoading={isVerifying}
                    disabled={
                      isVerifying ||
                      !txHash.trim() ||
                      !bscDepositInfo ||
                      !bscDepositClaim ||
                      bscDepositClaim.status !== "open" ||
                      new Date(bscDepositClaim.expiresAt).getTime() <=
                        Date.now()
                    }
                  >
                    {isVerifying
                      ? "Verifying on BSC…"
                      : "Verify Reserved Transaction"}
                  </Button>
                  <div className="flex items-start gap-2">
                    <span
                      title="A successful detection creates a pending review record. It does not increase your balance until an authorized administrator approves it."
                      aria-label="Manual review and balance safety help"
                      className="mt-0.5 inline-flex h-4 w-4 shrink-0 cursor-help items-center justify-center rounded-full border border-white/15 text-[10px] font-bold text-mist"
                    >
                      ?
                    </span>
                    <p className="text-[11px] leading-4 text-mist">
                      An exact amount reduces incorrect claims, but a separate
                      administrator must still validate independent ownership
                      evidence before any balance credit.
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>

            <div className="p-4 bg-violet/10 border border-violet/20 rounded-xl">
              <p className="text-xs text-violet leading-relaxed">
                <strong>Note:</strong> Only send USDT via the BNB Smart Chain
                (BEP20). Sending any other currency or using a different network
                may result in permanent loss of funds.
              </p>
            </div>
          </div>
        )}

        {activeTab === "withdraw" && (
          <div className="space-y-4">
            <Card variant="default" padding="md">
              <CardContent className="space-y-4">
                <h3 className="font-bold text-paper">⬆️ Withdraw USDT</h3>
                {withdrawLoading ? (
                  <SkeletonLoader count={1} variant="card" height="h-20" />
                ) : withdrawUnavailable ? (
                  <div className="rounded-xl border border-danger/25 bg-danger/5 p-3" role="alert">
                    <p className="text-sm text-mist">
                      {withdrawReadState.error ??
                        "Withdrawal information is temporarily unavailable."}
                    </p>
                    <Button
                      variant="secondary"
                      size="sm"
                      className="mt-3"
                      onClick={() => void loadWithdrawalInfo()}
                    >
                      Try again
                    </Button>
                  </div>
                ) : withdrawConfig ? (
                  <p className="text-sm text-mist">
                    Min ${withdrawConfig.minAmount.toFixed(2)}
                    {withdrawConfig.maxAmount
                      ? ` · Max $${withdrawConfig.maxAmount.toFixed(2)}`
                      : ""}
                    {" · "}Fee {withdrawConfig.feePercentage}%
                    {withdrawConfig.feeFlat > 0
                      ? ` + $${withdrawConfig.feeFlat.toFixed(2)}`
                      : ""}
                    {withdrawConfig.requestLimit !== null
                      ? ` · ${withdrawConfig.requestLimit} requests/day`
                      : ""}
                    {withdrawConfig.requiresAdminApproval
                      ? " · 🛡️ Reviewed by admin, sent manually"
                      : ""}
                  </p>
                ) : (
                  <p className="text-sm text-mist">
                    USDT withdrawals aren't open yet — check back soon.
                  </p>
                )}

                <div className="space-y-4">
                  <Input
                    label="Recipient Address (BEP20)"
                    placeholder="0x..."
                    value={withdrawAddress}
                    onChange={e => setWithdrawAddress(e.target.value)}
                    disabled={!withdrawConfig || withdrawUnavailable}
                  />
                  <Input
                    label="Amount"
                    type="number"
                    placeholder="0.00"
                    value={withdrawAmount}
                    onChange={e => setWithdrawAmount(e.target.value)}
                    disabled={!withdrawConfig || withdrawUnavailable}
                  />
                  {withdrawFeePreview && (
                    <p className="text-xs text-mist">
                      Fee: ${withdrawFeePreview.fee.toFixed(2)} · You'll receive
                      ${withdrawFeePreview.net.toFixed(2)}
                    </p>
                  )}
                  <div aria-live="polite">
                    {isWithdrawing ? (
                      <div
                        className="rounded-xl border border-blue/25 bg-blue/10 px-3 py-2.5 text-xs leading-5 text-blue"
                        role="status"
                      >
                        <p className="font-semibold text-paper">
                          Submitting your withdrawal request…
                        </p>
                        <p className="mt-0.5 text-mist">
                          Your request is being checked
                          and will remain pending for admin review. No external
                          transfer is sent from this screen.
                        </p>
                      </div>
                    ) : withdrawMessage ? (
                      <div
                        className={`rounded-xl border px-3 py-2.5 text-xs leading-5 ${withdrawMessage.type === "success" ? "border-success/25 bg-success/10 text-success" : "border-danger/25 bg-danger/10 text-danger"}`}
                        role={
                          withdrawMessage.type === "error" ? "alert" : "status"
                        }
                      >
                        <p className="font-semibold">
                          {withdrawMessage.type === "success"
                            ? "Withdrawal request received"
                            : "Withdrawal request could not continue"}
                        </p>
                        <p className="mt-0.5 text-paper/80">
                          {withdrawMessage.text}
                        </p>
                      </div>
                    ) : (
                      <p className="text-[11px] leading-4 text-mist">
                        Requests are reviewed by an administrator; your
                        The latest status will appear below.
                      </p>
                    )}
                  </div>
                  <Button
                    variant="primary"
                    fullWidth
                    isLoading={isWithdrawing}
                    disabled={!withdrawConfig || withdrawUnavailable}
                    onClick={handleWithdraw}
                  >
                    Request Withdrawal
                  </Button>
                </div>
              </CardContent>
            </Card>

            <div>
              <h4 className="mb-2 text-sm font-bold text-paper">
                Your Withdrawal Requests
              </h4>
              {withdrawUnavailable && withdrawReadState.data !== null && (
                <div className="mb-3 rounded-xl border border-danger/25 bg-danger/5 px-3 py-2 text-xs text-mist" role="status">
                  {withdrawReadState.error} Showing the last saved request status.
                  <button
                    type="button"
                    className="ml-2 font-semibold text-gold underline"
                    onClick={() => void loadWithdrawalInfo()}
                  >
                    Try again
                  </button>
                </div>
              )}
              {withdrawUnavailable && withdrawReadState.data === null ? (
                <div className="rounded-xl border border-danger/25 bg-danger/5 p-3" role="alert">
                  <p className="text-sm text-mist">
                    {withdrawReadState.error ?? "Withdrawal history is temporarily unavailable."}
                  </p>
                  <Button
                    variant="secondary"
                    size="sm"
                    className="mt-3"
                    onClick={() => void loadWithdrawalInfo()}
                  >
                    Try again
                  </Button>
                </div>
              ) : withdrawHistory.length === 0 ? (
                <EmptyState
                  title="No withdrawals yet"
                  description="Requests you submit will show up here with their review status."
                  icon="⬆️"
                />
              ) : (
                <div className="space-y-2">
                  {withdrawHistory.map(req => {
                    const badge = WITHDRAWAL_STATUS_BADGE[req.status];
                    return (
                      <Card key={req.id} variant="default" padding="sm">
                        <CardContent className="flex items-center justify-between">
                          <div>
                            <p className="text-sm font-semibold text-paper">
                              ${req.netAmount.toFixed(2)}{" "}
                              {req.currency.toUpperCase()}
                            </p>
                            <p className="text-[11px] text-mist">
                              {new Date(req.requestedAt).toLocaleString()}
                              {req.txHash
                                ? ` · tx ${req.txHash.slice(0, 10)}…`
                                : ""}
                            </p>
                            {req.status === "rejected" &&
                              req.rejectionReason && (
                                <p className="text-[11px] text-danger">
                                  {req.rejectionReason}
                                </p>
                              )}
                          </div>
                          <Badge variant={badge.variant} size="sm">
                            {badge.label}
                          </Badge>
                        </CardContent>
                      </Card>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === "history" && (
          <div className="space-y-5">
            <Card variant="default" padding="md">
              <CardContent>
                <div className="mb-4 flex items-center justify-between gap-3">
                  <div>
                    <h3 className="font-bold text-paper">Wallet Activity</h3>
                    <p className="mt-1 text-xs text-mist">
                      Your wallet activity history.
                    </p>
                  </div>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setActiveTab("overview")}
                  >
                    Back
                  </Button>
                </div>
                {historyLoading ? (
                  <SkeletonLoader count={4} variant="card" height="h-16" />
                ) : historyUnavailable && historyReadState.data === null ? (
                  <div className="rounded-xl border border-danger/25 bg-danger/5 p-3" role="alert">
                    <p className="text-sm text-mist">
                      {historyReadState.error ?? "Transaction history is temporarily unavailable."}
                    </p>
                    <Button
                      variant="secondary"
                      size="sm"
                      className="mt-3"
                      onClick={() => void loadWalletHistory()}
                    >
                      Try again
                    </Button>
                  </div>
                ) : walletTransactions.length === 0 ? (
                  <EmptyState
                    title="No wallet activity"
                        description="Your account activity will appear here."
                    icon="🕐"
                  />
                ) : (
                  <div className="space-y-2">
                    <div className="space-y-3 rounded-xl border border-white/5 bg-ink/30 p-3">
                      <label
                        className="sr-only"
                        htmlFor="wallet-activity-search"
                      >
                        Search wallet activity
                      </label>
                      <input
                        id="wallet-activity-search"
                        type="search"
                        value={historyQuery}
                        onChange={event => setHistoryQuery(event.target.value)}
                        placeholder="Search activity"
                        className="w-full rounded-lg border border-paper/10 bg-surface px-3 py-2 text-sm text-paper placeholder:text-mist focus:border-gold/50 focus:outline-none"
                      />
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                        <select
                          value={historyDirectionFilter}
                          onChange={event =>
                            setHistoryDirectionFilter(
                              event.target.value as
                                | "all"
                                | WalletTransactionRecord["direction"]
                            )
                          }
                          className="rounded-lg border border-paper/10 bg-surface px-2 py-2 text-xs text-paper focus:border-gold/50 focus:outline-none"
                          aria-label="Filter activity direction"
                        >
                          <option value="all">All flows</option>
                          <option value="credit">Credits</option>
                          <option value="debit">Debits</option>
                        </select>
                        <select
                          value={historyCurrencyFilter}
                          onChange={event =>
                            setHistoryCurrencyFilter(event.target.value)
                          }
                          className="rounded-lg border border-paper/10 bg-surface px-2 py-2 text-xs text-paper focus:border-gold/50 focus:outline-none"
                          aria-label="Filter activity asset"
                        >
                          <option value="all">All assets</option>
                          {availableTransactionCurrencies.map(currency => (
                            <option key={currency} value={currency}>
                              {walletCurrencyLabel(currency)}
                            </option>
                          ))}
                        </select>
                        <select
                          value={historyPeriodFilter}
                          onChange={event =>
                            setHistoryPeriodFilter(
                              event.target.value as "all" | "7d" | "30d"
                            )
                          }
                          className="col-span-2 rounded-lg border border-paper/10 bg-surface px-2 py-2 text-xs text-paper focus:border-gold/50 focus:outline-none sm:col-span-1"
                          aria-label="Filter activity date"
                        >
                          <option value="all">All dates</option>
                          <option value="7d">Last 7 days</option>
                          <option value="30d">Last 30 days</option>
                        </select>
                      </div>
                      <p className="text-[11px] text-mist">
                        Showing {filteredWalletTransactions.length} of the
                                latest {walletTransactions.length} activity entries.
                      </p>
                    </div>
                    {filteredWalletTransactions.map(transaction => {
                      const isCredit = transaction.direction === "credit";
                      return (
                        <div
                          key={transaction.id}
                          className="flex items-center justify-between gap-3 rounded-xl border border-white/5 bg-ink/30 p-3"
                        >
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-paper">
                              {transaction.description ||
                                transaction.referenceType.replace(/_/g, " ")}
                            </p>
                            <p className="mt-0.5 text-[11px] text-mist">
                              {new Date(transaction.createdAt).toLocaleString()}{" "}
                              · Balance{" "}
                              {walletAmount(
                                transaction.balanceAfter,
                                transaction.currency
                              )}{" "}
                              {walletCurrencyLabel(transaction.currency)}
                            </p>
                          </div>
                          <p
                            className={`shrink-0 text-sm font-bold tabular-nums ${isCredit ? "text-success" : "text-danger"}`}
                          >
                            {isCredit ? "+" : "−"}
                            {walletAmount(
                              transaction.amount,
                              transaction.currency
                            )}{" "}
                            {walletCurrencyLabel(transaction.currency)}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                )}
              </CardContent>
            </Card>

            <Card variant="default" padding="md">
              <CardContent>
                <div className="mb-4">
                  <h3 className="font-bold text-paper">Deposit Status</h3>
                  <p className="mt-1 text-xs text-mist">
                    BSC USDT deposits first need confirmations, then authorized
                    review. Your balance changes only after approval.
                  </p>
                </div>
                {historyLoading ? (
                  <SkeletonLoader count={2} variant="card" height="h-16" />
                ) : depositHistory.length === 0 ? (
                  <EmptyState
                    title="No deposits yet"
                    description="Submitted deposit transactions will appear here."
                    icon="⬇️"
                  />
                ) : (
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/5 bg-ink/30 p-3">
                      <label
                        className="text-xs text-mist"
                        htmlFor="deposit-status-filter"
                      >
                        Filter status
                      </label>
                      <select
                        id="deposit-status-filter"
                        value={depositStatusFilter}
                        onChange={event =>
                          setDepositStatusFilter(event.target.value)
                        }
                        className="rounded-lg border border-paper/10 bg-surface px-2 py-1.5 text-xs text-paper focus:border-gold/50 focus:outline-none"
                      >
                        <option value="all">All statuses</option>
                        {availableDepositStatuses.map(status => (
                          <option key={status} value={status}>
                            {(
                              DEPOSIT_STATUS_BADGE[status]?.label ?? status
                            ).replace(/^[^\p{L}\p{N}]*/u, "")}
                          </option>
                        ))}
                      </select>
                    </div>
                    {filteredDeposits.map(deposit => {
                      const reviewStatus = depositReviewStatus(deposit);
                      const status = DEPOSIT_STATUS_BADGE[reviewStatus] ?? {
                        variant: "default",
                        label: reviewStatus.replace(/_/g, " "),
                      };
                      const reviewDescription =
                        depositReviewDescription(deposit);
                      const explorerUrl = toBscExplorerUrl(
                        deposit.txHash,
                        deposit.network
                      );
                      return (
                        <div
                          key={deposit.id}
                          className="flex items-center justify-between gap-3 rounded-xl border border-white/5 bg-ink/30 p-3"
                        >
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-paper">
                              {walletAmount(deposit.amount, deposit.currency)}{" "}
                              {walletCurrencyLabel(deposit.currency)}
                            </p>
                            <p className="mt-0.5 truncate text-[11px] text-mist">
                              {deposit.network} · {deposit.confirmations}{" "}
                              confirmations · {deposit.txHash.slice(0, 12)}…
                            </p>
                            <p className="mt-0.5 text-[11px] text-mist">
                              {new Date(deposit.detectedAt).toLocaleString()}
                            </p>
                            {reviewDescription && (
                              <p
                                className={`mt-1 text-[11px] leading-4 ${reviewStatus === "rejected" ? "text-danger" : "text-mist"}`}
                              >
                                {reviewDescription}
                              </p>
                            )}
                            {deposit.reviewedAt && (
                              <p className="mt-0.5 text-[11px] text-mist">
                                Reviewed{" "}
                                {new Date(deposit.reviewedAt).toLocaleString()}
                              </p>
                            )}
                            {explorerUrl && (
                              <a
                                className="mt-1 inline-block text-[11px] font-semibold text-gold underline"
                                href={explorerUrl}
                                target="_blank"
                                rel="noreferrer"
                              >
                                View transaction
                              </a>
                            )}
                          </div>
                          <Badge variant={status.variant} size="sm">
                            {status.label}
                          </Badge>
                        </div>
                      );
                    })}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        )}

        {activeTab === "swap" && (
          <div className="space-y-4">
            <Card variant="default" padding="lg">
              <CardContent className="space-y-3 text-center">
                <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl border border-gold/20 bg-gold/10 text-2xl">⏳</div>
                <h3 className="text-lg font-bold text-paper">Swap & Points Conversion</h3>
                <span className="inline-flex rounded-full border border-gold/25 bg-gold/10 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.14em] text-gold">Coming soon</span>
                <p className="text-sm leading-6 text-mist">PAXI points conversion and token swaps are not available yet. Your points remain in your account and will not be deducted while this feature is unavailable.</p>
              </CardContent>
            </Card>
          </div>
        )}
      </main>
    </div>
  );
};

export default WalletPage;
