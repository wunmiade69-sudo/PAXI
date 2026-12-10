import React, { useState, useEffect } from 'react';
// PAXI Referral Command Card: an authenticated, Telegram-native invite surface.
// Referral codes and rewards stay server-issued; this component only renders and shares them.
import { useNavigate } from 'react-router-dom';
import { TopHeader } from '@/shared/layouts';
import { Card, CardContent, Button, Badge, SkeletonLoader, EmptyState } from '@/shared/components/ui';
import { useAuthStore } from '@stores/authStore';
import { haptics } from '@/lib/telegram/telegramClient';
import { buildTelegramReferralLink, buildTelegramReferralShareLink } from '@/lib/telegram/referralLink';
import { configService } from '@/lib/config/configService';
import { copyTextToClipboard } from '@/lib/clipboard';
import { EquippedIdentityAvatar } from '@/shared/components/common/EquippedIdentityAvatar';
import { getEquippedAvatarCosmetics, type EquippedAvatarCosmetic } from '@/shared/services/equippedCosmeticService';
import {
  getMyReferrals,
  getMyMilestoneProgress,
  getMyReferralCode,
  type ReferralEntry,
  type MilestoneProgress,
} from '../services/referralService';

const ReferralOgBadge: React.FC = () => (
  <span className="mt-2 inline-flex items-center gap-2 rounded-md border border-gold/30 bg-gold/10 px-2 py-1 text-[10px] font-bold uppercase tracking-[0.12em] text-gold">
    <svg viewBox="0 0 44 44" role="img" aria-label="PAXI OG badge" className="h-7 w-7 shrink-0" focusable="false">
      <title>PAXI OG badge</title>
      <defs>
        <linearGradient id="paxi-og-gold" x1="7" y1="5" x2="36" y2="39" gradientUnits="userSpaceOnUse">
          <stop stopColor="#FFF4BF" />
          <stop offset="0.45" stopColor="#F4C95D" />
          <stop offset="1" stopColor="#A86B12" />
        </linearGradient>
        <linearGradient id="paxi-og-core" x1="13" y1="10" x2="31" y2="34" gradientUnits="userSpaceOnUse">
          <stop stopColor="#19365D" />
          <stop offset="1" stopColor="#071526" />
        </linearGradient>
      </defs>
      <path d="M22 2.8 37 8.3v11.4c0 9.4-5.7 17.6-15 21.5C12.7 37.3 7 29.1 7 19.7V8.3L22 2.8Z" fill="url(#paxi-og-gold)" />
      <path d="m22 7 10.7 3.9v8.8c0 6.9-3.8 12.9-10.7 16.1-6.9-3.2-10.7-9.2-10.7-16.1v-8.8L22 7Z" fill="url(#paxi-og-core)" stroke="#FFE9A0" strokeOpacity=".7" />
      <path d="m22 11 2.2 6.7h7l-5.7 4.1 2.2 6.7-5.7-4.1-5.7 4.1 2.2-6.7-5.7-4.1h7L22 11Z" fill="url(#paxi-og-gold)" />
      <circle cx="22" cy="22" r="18" fill="none" stroke="#FFF9D5" strokeOpacity=".42" strokeWidth=".8" />
    </svg>
    OG founder badge
  </span>
);

export const ReferralPage: React.FC = () => {
  const navigate = useNavigate();
  const bootstrap = useAuthStore((s) => s.bootstrap);
  const [referrals, setReferrals] = useState<ReferralEntry[]>([]);
  const [milestones, setMilestones] = useState<MilestoneProgress[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [statisticsUnavailable, setStatisticsUnavailable] = useState(false);
  const [milestonesUnavailable, setMilestonesUnavailable] = useState(false);
  const [retryKey, setRetryKey] = useState(0);
  const [copied, setCopied] = useState(false);
  const [referralCode, setReferralCode] = useState<string | null>(null);
  const [shareError, setShareError] = useState<string | null>(null);
  const [referralAvatars, setReferralAvatars] = useState<Map<string, EquippedAvatarCosmetic>>(new Map());

  const config = configService.getConfig();
  const botUsername = config.telegramBotUsername.replace(/^@/, '').trim();
  const referralLink = referralCode && botUsername
    ? buildTelegramReferralLink(botUsername, referralCode)
    : null;

  useEffect(() => {
    if (!bootstrap) return;
    let isMounted = true;
    setIsLoading(true);
    setShareError(null);
    (async () => {
      try {
        // The invitation code is independent from history and milestone reads.
        // Do not hide an already-issued referral link merely because another
        // referral panel has a transient read failure.
        const [codeResult, referralResult] = await Promise.allSettled([
          getMyReferralCode(),
          getMyReferrals(),
        ]);
        const referralList = referralResult.status === 'fulfilled' ? referralResult.value : [];
        const validatedCount = referralList.filter((r) => r.isValidated).length;
        const avatarFrames = await getEquippedAvatarCosmetics(referralList.map((referral) => referral.userId)).catch((avatarError) => {
          console.warn('Could not load public referral equipped cosmetics', avatarError);
          return new Map<string, EquippedAvatarCosmetic>();
        });
        const milestoneResult = referralResult.status === 'fulfilled' ? await getMyMilestoneProgress(validatedCount)
          .then((value) => ({ status: 'fulfilled' as const, value }))
          .catch((reason) => ({ status: 'rejected' as const, reason })) : { status: 'rejected' as const };

        if (!isMounted) return;
        setReferrals(referralList);
        setStatisticsUnavailable(referralResult.status === 'rejected');
        setMilestonesUnavailable(milestoneResult.status === 'rejected');
        setReferralAvatars(avatarFrames);
        setMilestones(milestoneResult.status === 'fulfilled' ? milestoneResult.value : []);
        setReferralCode(codeResult.status === 'fulfilled' ? codeResult.value : null);

        if (codeResult.status !== 'fulfilled' || !codeResult.value) {
          console.warn('Referral link could not be prepared', codeResult.status === 'rejected' ? codeResult.reason : 'No code returned');
          setShareError('Your secure referral link is unavailable right now. Reopen this page after your Telegram session refreshes.');
        } else if (referralResult.status === 'rejected' || milestoneResult.status === 'rejected') {
          setShareError('Your invite link is ready. Some referral statistics are still refreshing.');
        }
      } catch (err) {
        console.error('Failed to load referral data:', err);
        if (isMounted) setShareError('Referral data could not be loaded right now.');
      } finally {
        if (isMounted) setIsLoading(false);
      }
    })();
    return () => {
      isMounted = false;
    };
  }, [bootstrap?.profile.id, retryKey]);

  const validatedReferrals = referrals.filter((r) => r.isValidated).length;
  const pendingReferrals = referrals.length - validatedReferrals;

  const handleCopyLink = async () => {
    if (!referralLink) {
      setShareError('Your referral link is still being prepared. Please try again shortly.');
      haptics.notification('warning');
      return;
    }

    try {
      await copyTextToClipboard(referralLink);
      setCopied(true);
      setShareError(null);
      haptics.notification('success');
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setShareError('Copy is unavailable here. Use Invite Friends to share through Telegram.');
      haptics.notification('warning');
    }
  };

  const handleInvite = () => {
    if (!referralLink) {
      setShareError('Your referral link is still being prepared. Please try again shortly.');
      haptics.notification('warning');
      return;
    }

    haptics.impact('medium');
    const shareUrl = buildTelegramReferralShareLink(referralLink);
    const telegramWebApp = window.Telegram?.WebApp as { openTelegramLink?: (url: string) => void } | undefined;

    try {
      if (typeof telegramWebApp?.openTelegramLink === 'function') {
        telegramWebApp.openTelegramLink(shareUrl);
      } else {
        // A direct same-tab HTTPS handoff is more reliable than a popup on iOS Safari.
        window.location.assign(shareUrl);
      }
      setShareError(null);
    } catch {
      setShareError('Telegram could not open the share sheet. Copy the invite link and try again.');
      haptics.notification('error');
    }
  };

  if (!bootstrap || isLoading) {
    return (
      <div className="min-h-screen bg-ink pb-24">
        <TopHeader title="Referral Program" showBack onBack={() => navigate('/')} />
        <main className="mx-auto max-w-2xl px-4 py-6 space-y-4">
          <SkeletonLoader count={3} variant="card" height="h-32" />
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-ink pb-24">
      <TopHeader title="Referral Program" showBack onBack={() => navigate('/')} />

      <main className="mx-auto max-w-2xl px-4 py-6 space-y-6">
        <Card variant="gradient" padding="lg" className="overflow-hidden border border-violet/25 shadow-[0_18px_42px_rgba(47,113,255,0.13)]">
          <CardContent className="space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-violet">Private invite route</p>
                <h3 className="mt-1 font-semibold text-paper">Your Referral Link</h3>
              </div>
              <span className="rounded-full border border-violet/30 bg-violet/10 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.1em] text-violet">Telegram</span>
            </div>
            <div className="rounded-2xl border border-white/8 bg-ink/65 p-4">
              <p className="text-[10px] text-mist mb-2 uppercase font-bold tracking-[0.16em]">Share this link with friends</p>
              <p className="text-sm font-mono text-tg-link break-all mb-4">
                {referralLink ?? 'Preparing your secure referral link…'}
              </p>
              <div className="grid grid-cols-2 gap-3">
                <Button variant="secondary" size="md" fullWidth onClick={handleCopyLink} disabled={!referralLink}>
                  {copied ? '✓ Copied!' : 'Copy Link'}
                </Button>
                <Button variant="primary" size="md" fullWidth onClick={handleInvite} disabled={!referralLink}>
                  Invite Friends
                </Button>
              </div>
              {shareError ? <p className="mt-3 text-xs text-red-300" role="alert">{shareError}</p> : null}
            </div>
            <p className="text-xs leading-5 text-mist">New friends start as pending. Their invite is confirmed after one daily check-in and one mining claim.</p>
          </CardContent>
        </Card>

        <Card variant="default" padding="lg">
          <CardContent>
            <div className="grid grid-cols-3 gap-4 text-center">
              <div>
                <p className="text-2xl font-bold text-tg-link">{statisticsUnavailable ? '—' : referrals.length}</p>
                <p className="text-[10px] text-mist uppercase font-bold mt-1">Registered</p>
              </div>
              <div>
                <p className="text-2xl font-bold text-gold">{statisticsUnavailable ? '—' : pendingReferrals}</p>
                <p className="text-[10px] text-mist uppercase font-bold mt-1">Pending</p>
              </div>
              <div>
                <p className="text-2xl font-bold text-green-400">{statisticsUnavailable ? '—' : validatedReferrals}</p>
                <p className="text-[10px] text-mist uppercase font-bold mt-1">Confirmed</p>
              </div>
            </div>
          </CardContent>
        </Card>

        {(statisticsUnavailable || milestonesUnavailable) && <div role="alert" className="rounded-xl border border-danger/25 p-3 text-sm text-mist"><p>Some referral statistics are unavailable. Failed reads are not counted as zero.</p><Button variant="secondary" size="sm" className="mt-2" onClick={() => setRetryKey((key) => key + 1)}>Refresh statistics</Button></div>}

        <div>
          <h3 className="mb-4 font-bold text-paper px-1">Milestones</h3>
          {milestonesUnavailable ? <p className="text-sm text-mist">Milestone progress is unavailable.</p> : milestones.length === 0 ? (
            <p className="text-sm text-mist">No milestones configured yet.</p>
          ) : (
            <div className="space-y-2">
              {milestones.map((m) => (
                <Card key={m.milestoneCount} variant="default" padding="md">
                  <CardContent className="flex items-center justify-between">
                    <div>
                      <p className="font-medium text-paper">Refer {m.milestoneCount} Friends</p>
                      <p className="text-xs text-mist">{m.label}</p>
                      {m.milestoneCount === 100 && <ReferralOgBadge />}
                    </div>
                    {m.isClaimed ? (
                      <Badge variant="success" size="sm">✓ Delivered</Badge>
                    ) : m.isReached ? (
                      <Badge variant="default" size="sm">Threshold reached</Badge>
                    ) : (
                      <Badge variant="default" size="sm">{validatedReferrals}/{m.milestoneCount}</Badge>
                    )}
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </div>

        <div>
          <h3 className="mb-4 font-bold text-paper px-1">Referral History</h3>
          {statisticsUnavailable ? <p className="text-sm text-mist">Referral history is unavailable.</p> : referrals.length > 0 ? (
            <div className="space-y-3">
              {referrals.map((referral) => (
                <Card key={referral.id} variant="default" padding="md">
                  <CardContent className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <EquippedIdentityAvatar displayName={referral.displayName} cosmetic={referralAvatars.get(referral.userId)} className="h-10 w-10" />
                      <div>
                        <p className="font-medium text-paper">{referral.displayName}</p>
                        <p className="text-[10px] text-mist uppercase font-bold">Joined {new Date(referral.joinedAt).toLocaleDateString()}</p>
                        {!referral.isValidated && (() => {
                          const completedActivities = Math.min(2, Math.max(0, referral.qualifyingActivityCount));
                          const remainingActivities = 2 - completedActivities;
                          const progressPercent = completedActivities * 50;
                          return (
                            <div
                              className="mt-2 w-full max-w-xs"
                              aria-label={`${remainingActivities} qualifying activities left`}
                              title="The invite becomes confirmed after one daily check-in and one mining claim."
                            >
                              <div className="flex items-center justify-between gap-2 text-[10px] font-semibold uppercase tracking-[0.08em] text-gold">
                                <span>{completedActivities}/2 activities</span>
                                <span>{remainingActivities} left</span>
                              </div>
                              <div
                                className="mt-1 h-1.5 overflow-hidden rounded-full bg-gold/15"
                                role="progressbar"
                                aria-valuemin={0}
                                aria-valuemax={2}
                                aria-valuenow={completedActivities}
                                aria-label={`${completedActivities} of 2 qualifying activities completed`}
                              >
                                <div
                                  className="h-full rounded-full bg-gold transition-[width] duration-200"
                                  style={{ width: `${progressPercent}%` }}
                                />
                              </div>
                              <Button
                                variant="secondary"
                                size="sm"
                                className="mt-2"
                                onClick={handleCopyLink}
                                disabled={!referralLink}
                                title="Copy your unique PAXI referral link"
                              >
                                {copied ? '✓ Link copied' : 'Share Referral Link'}
                              </Button>
                            </div>
                          );
                        })()}
                      </div>
                    </div>
                    <Badge variant={referral.isValidated ? 'success' : 'default'} size="sm">
                      {referral.isValidated ? 'Confirmed' : 'Registered · pending'}
                    </Badge>
                  </CardContent>
                </Card>
              ))}
            </div>
          ) : (
            <EmptyState title="No referrals yet" description="Invite friends to begin building your network." icon="🤝" />
          )}
        </div>
      </main>
    </div>
  );
};

export default ReferralPage;
