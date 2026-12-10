/*
 * PAXI style reminder: preserve the existing compact Telegram Mini App card,
 * gold verified-reward accent, native haptics, and concise action language.
 * This file must never credit Points from the browser; only the verified server
 * session can confirm and reconcile an ad reward.
 */
import React, { useEffect, useRef, useState } from "react";
import { Card, CardContent, Button } from "@/shared/components/ui";
import { haptics } from "@/lib/telegram/telegramClient";
import { useAuthStore } from "@stores/authStore";
import { prepareRewardedAd, showRewardedAd } from "@/lib/ads/monetagClient";
import {
  getAdRewardSession,
  startAdRewardSession,
} from "../services/adRewardService";
import { createRewardedAdFlow, initialRewardedAdView } from "../services/rewardedAdFlow";

/**
 * PAXI Watch Ads mark: a compact rewarded-media glyph, not a decorative emoji.
 * It deliberately carries no reward state; only the verified server response
 * controls the surrounding card's claim and confirmation messaging.
 */
const RewardedAdGlyph: React.FC = () => (
  <svg viewBox="0 0 48 48" fill="none" aria-hidden="true" className="h-6 w-6">
    <path
      d="M8.75 15.25c0-2.485 2.015-4.5 4.5-4.5h18.5c2.485 0 4.5 2.015 4.5 4.5v17.5c0 2.485-2.015 4.5-4.5 4.5h-18.5a4.5 4.5 0 0 1-4.5-4.5v-17.5Z"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinejoin="round"
    />
    <path
      d="M36.25 21.25 42 17.9v12.2l-5.75-3.35v-5.5Z"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="m20.75 19.1 7.2 4.35a.65.65 0 0 1 0 1.1l-7.2 4.35a.65.65 0 0 1-.99-.55v-8.7a.65.65 0 0 1 .99-.55Z"
      fill="currentColor"
    />
    <path
      d="M13.75 6.5v3M9.5 8h3M35.5 39.5v3M32.5 41h3"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
    />
  </svg>
);

export const AdRewardCard: React.FC = () => {
  const accountId = useAuthStore((state) => state.bootstrap?.profile.id);
  const [view, setView] = useState(initialRewardedAdView);
  const flow = useRef<ReturnType<typeof createRewardedAdFlow> | null>(null);
  useEffect(() => {
    setView({ ...initialRewardedAdView });
    if (!accountId) return;
    const instance = createRewardedAdFlow({
      prepare: prepareRewardedAd, start: startAdRewardSession, read: getAdRewardSession, show: showRewardedAd,
      refreshWallet: () => useAuthStore.getState().refreshWallet(),
      isCurrent: () => useAuthStore.getState().bootstrap?.profile.id === accountId,
    }, (next) => {
      setView(next);
      if (next.phase === 'success' && !next.message) haptics.notification('success');
    });
    flow.current = instance;
    return () => { instance.dispose(); if (flow.current === instance) flow.current = null; };
  }, [accountId]);
  const { phase: status, rewardAmount, message: errorMessage } = view;
  const currency = view.rewardCurrency === 'points' ? 'PTS' : view.rewardCurrency === 'tokens' ? 'PAXI' : view.rewardCurrency?.toUpperCase();
  const isBusy = status === 'preparing' || status === 'playing' || status === 'verifying' || status === 'pending';

  return (
    <Card
      variant="default"
      padding="lg"
      className="mb-6 overflow-hidden border border-gold/15 bg-surface shadow-[0_14px_32px_rgba(3,2,12,0.15)]"
    >
      <CardContent className="space-y-3.5">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-gold">
              Sponsored rewards
            </p>
            <h3 className="mt-0.5 font-semibold text-paper">
              Watch an ad, earn rewards
            </h3>
          </div>
          <span
            className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gold/[0.13] text-gold ring-1 ring-inset ring-gold/25 shadow-[0_0_0_4px_rgba(214,174,84,0.035)]"
            aria-label="Rewarded advert"
          >
            <RewardedAdGlyph />
          </span>
        </div>

        <p className="text-sm leading-6 text-mist">
          {rewardAmount === null ? 'Choose when to watch. PAXI confirms the reward and your daily eligibility on the server.'
            : `Reward for this view: ${rewardAmount.toLocaleString()} ${currency}. Credit requires provider confirmation.`}
        </p>

        <ol className="grid grid-cols-3 gap-2 text-xs" aria-label="Ad reward steps">
          {['Watch', 'Verify', 'Reward'].map((label, index) => <li key={label}
            className={`rounded-lg border px-2 py-2 text-center ${status === 'success' || (index === 0 && status === 'playing') || (index === 1 && (status === 'verifying' || status === 'pending')) ? 'border-gold/30 bg-gold/10 text-gold' : 'border-paper/10 text-mist'}`}>
            {index + 1}. {label}
          </li>)}
        </ol>
        <p
          className="text-xs leading-5 text-mist/75"
          role="status"
          aria-live="polite"
        >
          Follow the ad’s instructions. Only an eligible provider-confirmed view
          can earn a reward; closing an ad is not proof of completion.
        </p>

        {status === "success" ? (
          <div className="space-y-3"><p className="text-sm font-medium text-green-400" role="status">
            Reward confirmed! {rewardAmount?.toLocaleString()} {currency} were
            added to your Wallet.
          </p><Button variant="secondary" fullWidth onClick={() => flow.current?.reset()}>Back to ad rewards</Button></div>
        ) : (
          <Button
            variant="primary"
            size="md"
            fullWidth
            disabled={!accountId || isBusy}
            onClick={() => { haptics.selection(); void flow.current?.watch(); }}
          >
            {status === "preparing" && "Loading ad…"}
            {status === "playing" && "Watching ad… keep it open"}
            {status === "verifying" && "Waiting for provider confirmation…"}
            {status === "pending" && "View awaiting verification"}
            {(status === "idle" || status === "error") &&
              "Watch ad"}
          </Button>
        )}

        {status === 'pending' && <Button variant="secondary" fullWidth onClick={() => void flow.current?.checkStatus()}>Check view status</Button>}
        <p className="text-[11px] leading-5 text-mist">One ad per tap. Closing an ad does not confirm a reward. No automatic replay.</p>

        {errorMessage && (
          <p
            className={`text-xs leading-5 ${status === "error" ? "text-danger" : "text-mist"}`}
          >
            {errorMessage}
          </p>
        )}
      </CardContent>
    </Card>
  );
};

export default AdRewardCard;
