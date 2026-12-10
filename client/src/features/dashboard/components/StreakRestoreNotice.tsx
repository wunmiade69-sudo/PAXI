import React, { useEffect, useRef, useState, type JSX } from 'react';
import { Link } from 'react-router-dom';
import { haptics } from '@/lib/telegram/telegramClient';
import { getMyStreakRestoreNotice, type StreakRestoreNotice as StreakRestoreNoticeData } from '../services/streakRestoreNoticeService';

const DISMISSED_NOTICE_KEY = 'paxi:dismissed-streak-restore-notice';
const CONFETTI_COLORS = ['#46d49a', '#f2b84b', '#55b9f3', '#8b7cf6', '#f5f3fa'];
const CONFETTI_PIECES = Array.from({ length: 24 }, (_, index) => ({
  id: index,
  x: `${-132 + ((index * 47) % 265)}px`,
  y: `${54 + ((index * 19) % 54)}px`,
  rotation: `${(index % 2 === 0 ? 1 : -1) * (180 + ((index * 31) % 360))}deg`,
  delay: `${(index % 6) * 24}ms`,
  color: CONFETTI_COLORS[index % CONFETTI_COLORS.length],
}));

export function StreakRestoreNotice(): JSX.Element | null {
  const [notice, setNotice] = useState<StreakRestoreNoticeData | null>(null);
  const [isDismissed, setIsDismissed] = useState(false);
  const [isCelebrating, setIsCelebrating] = useState(false);
  const celebrationTimer = useRef<number | null>(null);

  useEffect(() => () => {
    if (celebrationTimer.current !== null) window.clearTimeout(celebrationTimer.current);
  }, []);

  useEffect(() => {
    let mounted = true;
    getMyStreakRestoreNotice()
      .then((value) => {
        if (!mounted || !value) return;
        setNotice(value);
        try {
          setIsDismissed(window.localStorage.getItem(DISMISSED_NOTICE_KEY) === value.createdAt);
        } catch {
          setIsDismissed(false);
        }
      })
      .catch(() => {
        // The dashboard remains usable if the optional notice read is unavailable.
      });
    return () => { mounted = false; };
  }, []);

  if (!notice || (isDismissed && !isCelebrating)) return null;

  const dismiss = () => {
    setIsDismissed(true);
    setIsCelebrating(true);
    celebrationTimer.current = window.setTimeout(() => setIsCelebrating(false), 1100);
    try {
      window.localStorage.setItem(DISMISSED_NOTICE_KEY, notice.createdAt);
    } catch {
      // Dismissal is best-effort when browser storage is unavailable.
    }
  };

  return (
    <section
      className="relative mb-5 overflow-visible rounded-2xl border border-emerald-400/35 bg-emerald-500/10 p-4 shadow-[0_12px_28px_rgba(16,185,129,0.12)]"
      role="status"
      aria-live="polite"
    >
      {isCelebrating && (
        <div className="pointer-events-none absolute inset-x-0 top-1/2 z-10" aria-hidden="true">
          {CONFETTI_PIECES.map((piece) => (
            <span
              key={piece.id}
              className="paxi-confetti-piece"
              style={{
                '--paxi-confetti-x': piece.x,
                '--paxi-confetti-y': piece.y,
                '--paxi-confetti-rotation': piece.rotation,
                '--paxi-confetti-delay': piece.delay,
                backgroundColor: piece.color,
              } as React.CSSProperties}
            />
          ))}
        </div>
      )}
      {!isDismissed && <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-400/20 text-xl" aria-hidden="true">🔥</div>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-3">
            <h2 className="text-sm font-bold text-emerald-200">Your streak is back</h2>
            <button type="button" onClick={dismiss} className="rounded-lg px-2 py-1 text-xs text-emerald-200/80 transition-colors hover:bg-emerald-400/15 hover:text-emerald-100" aria-label="Dismiss streak restored notification">Dismiss</button>
          </div>
          <p className="mt-1 text-sm leading-relaxed text-emerald-100/90">
            Good news — PAXI successfully restored your {notice.restoredStreakCount}-day streak. Your next daily check-in will continue from there.
          </p>
          <Link
            to="/checkin"
            onClick={() => haptics.selection()}
            className="mt-3 inline-flex min-h-10 items-center rounded-xl bg-emerald-300 px-3 text-xs font-bold text-emerald-950 transition-transform active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-200"
          >
            Continue your streak
          </Link>
        </div>
      </div>}
    </section>
  );
}
