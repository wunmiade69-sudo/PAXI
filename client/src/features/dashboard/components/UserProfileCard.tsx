import React from 'react';
import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { getMyProfilePhoto } from '@/features/profile/services/profilePhotoService';
import { Badge, ProgressBar } from '@/shared/components/ui';
import { Bell, Flame } from 'lucide-react';
import { Link } from 'react-router-dom';
import { EquippedIdentityAvatar } from '@/shared/components/common/EquippedIdentityAvatar';
import type { EquippedAvatarCosmetic } from '@/shared/services/equippedCosmeticService';

// PAXI Telegram-native dark console: a compact account-status rail with explicit level and streak signals.

interface UserProfileCardProps {
  ownerId: string;
  username: string;
  level: number;
  xp: number;
  maxXp?: number;
  vipStatus: string | null;
  avatar?: string;
  equippedCosmetic?: EquippedAvatarCosmetic | null;
  streakDays?: number;
  notificationCount?: number;
}

function getVipTone(status: string | null): 'warning' | 'info' | 'premium' | 'vip' | 'secondary' {
  const normalized = status?.toLowerCase() ?? '';
  if (normalized.includes('platinum') || normalized.includes('diamond') || normalized.includes('vip 3')) return 'vip';
  if (normalized.includes('gold') || normalized.includes('vip 2')) return 'premium';
  if (normalized.includes('silver')) return 'info';
  if (normalized.includes('bronze') || normalized.includes('vip 1')) return 'warning';
  return 'secondary';
}

function getGreeting(hour: number): string {
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

function getNextGreetingBoundary(now: Date): Date {
  const boundary = new Date(now);
  const hour = now.getHours();

  if (hour < 12) boundary.setHours(12, 0, 1, 0);
  else if (hour < 18) boundary.setHours(18, 0, 1, 0);
  else boundary.setDate(boundary.getDate() + 1), boundary.setHours(0, 0, 1, 0);

  return boundary;
}

function useLocalGreeting(): string {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const nextBoundary = getNextGreetingBoundary(now);
    const timeout = window.setTimeout(() => setNow(new Date()), Math.max(1_000, nextBoundary.getTime() - Date.now()));
    return () => window.clearTimeout(timeout);
  }, [now]);

  return getGreeting(now.getHours());
}

/**
 * Top-of-Home greeting strip: avatar, VIP badge, level/XP, streak.
 * Matches the mockup's header - not a "card" among cards, this sits
 * directly on the page background.
 */
export const UserProfileCard: React.FC<UserProfileCardProps> = ({
  ownerId,
  username,
  level,
  xp,
  maxXp,
  vipStatus,
  avatar,
  equippedCosmetic,
  streakDays,
  notificationCount,
}) => {
  const greeting = useLocalGreeting();
  const queryClient = useQueryClient();
  const { data: savedAvatar } = useQuery({
    queryKey: ['profile-photo', ownerId],
    queryFn: () => getMyProfilePhoto(ownerId),
    enabled: Boolean(ownerId && ownerId !== 'dev-user'),
    staleTime: 30 * 60_000,
    refetchInterval: 45 * 60_000,
    refetchIntervalInBackground: false,
    retry: 1,
  });
  useEffect(() => {
    const refreshPhoto = () => { void queryClient.invalidateQueries({ queryKey: ['profile-photo', ownerId] }); };
    window.addEventListener('paxi:profile-photo-updated', refreshPhoto);
    return () => window.removeEventListener('paxi:profile-photo-updated', refreshPhoto);
  }, [ownerId, queryClient]);
  const isVip = Boolean(vipStatus && vipStatus.toLowerCase() !== 'none');

  return (
    <section
      aria-label="Account overview"
      className="relative mb-5 overflow-hidden rounded-2xl border border-paper/8 bg-surface px-3.5 py-3.5 shadow-[0_16px_36px_rgba(3,2,12,0.2)]"
    >
      <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-gold/60 to-transparent" />
      <div className="flex items-center justify-between gap-3.5">
        <div className="flex min-w-0 items-center gap-3.5">
        <EquippedIdentityAvatar
          displayName={username}
          photoUrl={savedAvatar ?? avatar}
          cosmetic={equippedCosmetic}
          className="h-14 w-14"
          imageClassName="rounded-full border-2 border-gold/90"
        />
        <div className="min-w-0">
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-mist">{greeting}</p>
          <div className="mt-0.5 flex items-center gap-2">
            <h2 className="truncate text-xl font-bold tracking-tight text-paper">{username}</h2>
            {isVip && (
              <Badge variant={getVipTone(vipStatus)} size="sm">
                {vipStatus}
              </Badge>
            )}
          </div>
          <div className="mt-2 flex items-center gap-2">
            <span className="rounded-md border border-violet/20 bg-violet/10 px-1.5 py-0.5 text-[11px] font-semibold text-violet">Level {level}</span>
            {maxXp !== undefined && maxXp > 0 && <div className="min-w-0 flex-1 max-w-28">
              <ProgressBar value={xp} max={maxXp} variant="gradient" size="sm" />
            </div>}
            <Link to="/level" className="whitespace-nowrap text-[11px] tabular-nums text-mist hover:text-gold">
              {xp.toLocaleString()}{maxXp !== undefined && maxXp > 0 ? `/${maxXp.toLocaleString()}` : ' XP'}
            </Link>
          </div>
        </div>
      </div>

      <div className="flex shrink-0 flex-col items-end gap-2">
        {notificationCount !== undefined && (
          <Link to="/notifications" className="relative flex h-10 w-10 items-center justify-center rounded-xl border border-paper/10 bg-ink/55 text-gold shadow-[0_8px_18px_rgba(3,2,12,0.16)] transition-transform duration-150 active:scale-95" aria-label="Notifications">
            <Bell size={18} strokeWidth={1.8} />
            {notificationCount > 0 && (
              <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-danger text-[10px] font-bold text-paper">
                {notificationCount}
              </span>
            )}
          </Link>
        )}
        {streakDays !== undefined && (
          <div className="flex min-w-[74px] items-center justify-end gap-1.5 rounded-xl border border-gold/15 bg-ink/55 px-2 py-1.5 shadow-[0_8px_18px_rgba(3,2,12,0.16)]">
            <Flame size={15} className="text-gold" fill="currentColor" strokeWidth={1.5} />
            <div className="text-right leading-none">
              <p className="text-sm font-bold tabular-nums text-gold">{streakDays}</p>
              <p className="mt-0.5 text-[9px] font-medium uppercase tracking-[0.1em] text-mist">streak</p>
            </div>
          </div>
        )}
      </div>
      </div>
    </section>
  );
};

export default UserProfileCard;
