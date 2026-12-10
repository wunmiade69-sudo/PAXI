import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { haptics } from '@/lib/telegram/telegramClient';

interface DailyCheckinCountdownProps {
  checkinDate?: string | null;
  compact?: boolean;
  showAction?: boolean;
}

function getNextUtcMidnight(now: Date): number {
  return Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);
}

function formatRemaining(milliseconds: number): string {
  const totalSeconds = Math.max(0, Math.ceil(milliseconds / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export const DailyCheckinCountdown: React.FC<DailyCheckinCountdownProps> = ({ checkinDate, compact = false, showAction = true }) => {
  const [now, setNow] = useState(() => new Date());
  const todayUtc = useMemo(() => now.toISOString().slice(0, 10), [now]);
  const hasCheckedInToday = checkinDate === todayUtc;
  const remaining = hasCheckedInToday ? Math.max(0, getNextUtcMidnight(now) - now.getTime()) : 0;

  useEffect(() => {
    if (!hasCheckedInToday) return;
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, [hasCheckedInToday]);

  if (compact) {
    return (
      <Link to="/checkin" onClick={() => haptics.selection()}
        className="mb-4 flex min-h-11 items-center justify-between gap-3 rounded-xl border border-paper/10 bg-surface px-3 py-2 text-xs focus-visible:outline-gold">
        <span className="font-medium text-paper">Daily check-in</span>
        <span className={hasCheckedInToday ? 'tabular-nums text-mist' : 'font-semibold text-gold'}>
          {hasCheckedInToday ? `Next in ${formatRemaining(remaining)}` : 'Claim daily rewards'}
        </span>
      </Link>
    );
  }

  return (
    <section className="rounded-2xl border border-gold/20 bg-gold/5 p-4" aria-label="Daily check-in reset">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-gold">Daily check-in</p>
          <h2 className="mt-1 text-base font-semibold text-paper">
            {hasCheckedInToday ? 'Next check-in opens in' : 'Your check-in is ready'}
          </h2>
        </div>
        <span className="text-2xl" aria-hidden="true">🎁</span>
      </div>
      {hasCheckedInToday ? (
        <p className="mt-3 font-mono text-2xl font-bold tracking-wider text-gold" aria-label={`${formatRemaining(remaining)} until next check-in`}>
          {formatRemaining(remaining)}
        </p>
      ) : showAction ? (
        <Link
          to="/checkin"
          onClick={() => haptics.selection()}
          className="mt-3 inline-flex min-h-11 items-center rounded-xl bg-gold px-4 text-sm font-bold text-ink transition-transform active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
        >
          Check in now
        </Link>
      ) : null}
      <p className="mt-2 text-xs text-mist">Times reset at 00:00 UTC. Rewards are confirmed by PAXI after you claim.</p>
    </section>
  );
};
