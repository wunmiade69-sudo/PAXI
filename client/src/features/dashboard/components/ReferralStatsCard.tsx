/**
 * PAXI style reminder: preserve the existing dark Telegram Mini App visual
 * system, compact card rhythm, current gold/violet accents, safe-area spacing,
 * and native haptic interactions. This component adds live referral data and
 * one-click link copying only; it never creates rewards or referral mutations.
 */
import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Card, CardContent, Button, SkeletonLoader } from '@/shared/components/ui';
import { getMyReferralCode, getMyReferrals } from '@/features/referrals/services/referralService';
import { configService } from '@/lib/config/configService';
import { copyTextToClipboard } from '@/lib/clipboard';
import { haptics } from '@/lib/telegram/telegramClient';
import { buildTelegramReferralLink } from '@/lib/telegram/referralLink';

interface ReferralStats {
  registeredFriends: number;
  pendingFriends: number;
  verifiedFriends: number;
}

export const ReferralStatsCard: React.FC = () => {
  const [stats, setStats] = useState<ReferralStats | null>(null);
  const [referralCode, setReferralCode] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isCopied, setIsCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const config = configService.getConfig();
  const botUsername = config.telegramBotUsername.replace(/^@/, '').trim();
  const referralLink = referralCode && botUsername
    ? buildTelegramReferralLink(botUsername, referralCode)
    : null;

  useEffect(() => {
    let cancelled = false;

    setIsLoading(true);
    setError(null);

    Promise.allSettled([getMyReferrals(), getMyReferralCode()])
      .then(([referralsResult, codeResult]) => {
        if (cancelled) return;
        const referrals = referralsResult.status === 'fulfilled' ? referralsResult.value : [];
        const verifiedFriends = referrals.filter((referral) => referral.isValidated).length;
        setStats({
          registeredFriends: referrals.length,
          pendingFriends: referrals.length - verifiedFriends,
          verifiedFriends,
        });
        setReferralCode(codeResult.status === 'fulfilled' ? codeResult.value : null);
        if (codeResult.status !== 'fulfilled' || !codeResult.value) {
          setError('Your referral link is refreshing. Open Referrals if it does not appear shortly.');
        } else if (referralsResult.status === 'rejected') {
          setError('Your link is ready. Referral statistics are still refreshing.');
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const handleCopyReferralLink = async () => {
    if (!referralLink) {
      setError('Your referral link is still being prepared. Please try again shortly.');
      haptics.notification('warning');
      return;
    }

    try {
      await copyTextToClipboard(referralLink);
      setIsCopied(true);
      setError(null);
      haptics.notification('success');
      window.setTimeout(() => setIsCopied(false), 2000);
    } catch {
      setError('Copy is unavailable here. Open Referrals to share through Telegram.');
      haptics.notification('warning');
    }
  };

  return (
    <Card variant="default" padding="md" className="border-violet/25 bg-card/95">
      <CardContent>
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-violet/90">Referral Stats</p>
            <h2 className="mt-1 text-base font-semibold text-white">Grow your PAXI circle</h2>
          </div>
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-violet/15 text-xl" aria-hidden="true">
            👥
          </div>
        </div>

        {isLoading ? (
          <div className="mt-4 grid grid-cols-3 gap-2" aria-label="Loading referral stats">
            <SkeletonLoader variant="card" height="h-16" />
            <SkeletonLoader variant="card" height="h-16" />
            <SkeletonLoader variant="card" height="h-16" />
          </div>
        ) : error && !stats ? (
          <div className="mt-4 rounded-xl border border-danger/25 bg-danger/5 px-3 py-3 text-xs text-mist" role="alert">
            {error}
          </div>
        ) : (
          <>
            <p className="mt-3 text-xs leading-5 text-mist">A friend is confirmed after one daily check-in and one mining claim.</p>
            <div className="mt-4 grid grid-cols-3 gap-2" aria-live="polite">
              <div className="rounded-xl border border-border/60 bg-ink/45 px-3 py-3">
                <p className="text-[10px] text-mist">Registered</p>
                <p className="mt-1 text-xl font-bold text-white">{stats?.registeredFriends ?? 0}</p>
              </div>
              <div className="rounded-xl border border-border/60 bg-ink/45 px-3 py-3">
                <p className="text-[10px] text-mist">Pending</p>
                <p className="mt-1 text-xl font-bold text-gold">{stats?.pendingFriends ?? 0}</p>
              </div>
              <div className="rounded-xl border border-border/60 bg-ink/45 px-3 py-3">
                <p className="text-[10px] text-mist">Confirmed</p>
                <p className="mt-1 text-xl font-bold text-green-400">{stats?.verifiedFriends ?? 0}</p>
              </div>
            </div>

            <Button
              type="button"
              variant="ghost"
              size="sm"
              fullWidth
              disabled={!referralLink}
              onClick={handleCopyReferralLink}
              className="mt-3 min-h-11 border-violet/25 bg-violet/10 text-violet hover:bg-violet/15 hover:text-violet"
              aria-label={isCopied ? 'Referral link copied' : 'Copy referral link'}
            >
              {isCopied ? '✓ Link copied' : referralLink ? 'Copy referral link' : 'Preparing referral link…'}
            </Button>
          </>
        )}

        {error && stats ? <p className="mt-3 text-xs text-red-300" role="alert">{error}</p> : null}

        <Link
          to="/referral"
          onClick={() => haptics.selection()}
          className="mt-4 flex min-h-11 items-center justify-between rounded-xl border border-violet/25 bg-violet/10 px-3 text-sm font-semibold text-violet transition-colors hover:bg-violet/15 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet active:scale-[0.98]"
        >
          <span>View invite status</span>
          <span aria-hidden="true">→</span>
        </Link>
      </CardContent>
    </Card>
  );
};

export default ReferralStatsCard;
