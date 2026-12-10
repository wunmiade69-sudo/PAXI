/**
 * PAXI style reminder: retain the compact Telegram-native dark console, gold
 * value markers, blue navigation affordances, and trustworthy server-backed
 * status language. This card reads canonical Guild War contribution analytics;
 * it does not calculate or modify scores, rewards, roles, or wallet state.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Card, CardContent, SkeletonLoader } from '@/shared/components/ui';
import {
  getMyGuildWarContributors,
  type GuildWarContributorStanding,
} from '@/features/guilds/services/guildService';
import { haptics } from '@/lib/telegram/telegramClient';

interface GuildWarContributorCardProps {
  seasonId: string | null | undefined;
}

const formatPoints = (value: number | null | undefined): string => {
  const safeValue = Number(value ?? 0);
  if (!Number.isFinite(safeValue)) return '0';
  return safeValue.toLocaleString(undefined, { maximumFractionDigits: 0 });
};

const formatPercent = (value: number | null | undefined): string => {
  const safeValue = Number(value ?? 0);
  if (!Number.isFinite(safeValue) || safeValue <= 0) return '0%';
  return `${Math.min(safeValue * 100, 100).toFixed(safeValue >= 0.1 ? 0 : 1)}%`;
};

const roleLabel = (role: GuildWarContributorStanding['role']): string => {
  if (role === 'leader') return 'Leader';
  if (role === 'officer') return 'Officer';
  if (role === 'former_member') return 'Former';
  return 'Member';
};

export const GuildWarContributorCard: React.FC<GuildWarContributorCardProps> = ({ seasonId }) => {
  const [standings, setStandings] = useState<GuildWarContributorStanding[]>([]);
  const [isLoading, setIsLoading] = useState(Boolean(seasonId));
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    if (!seasonId) {
      setStandings([]);
      setError(null);
      setIsLoading(false);
      return () => { cancelled = true; };
    }

    setIsLoading(true);
    setError(null);
    getMyGuildWarContributors(seasonId, 5)
      .then((rows) => {
        if (!cancelled) setStandings(rows);
      })
      .catch((loadError) => {
        if (!cancelled) {
          console.warn('Guild War contributor standings could not be loaded', loadError);
          setStandings([]);
          setError('War analytics are temporarily unavailable.');
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => { cancelled = true; };
  }, [seasonId]);

  const guild = standings[0] ?? null;
  const myStanding = useMemo(
    () => standings.find((standing) => standing.is_current_user) ?? null,
    [standings],
  );

  return (
    <Card variant="default" padding="md" className="border-gold/25 bg-card/95">
      <CardContent>
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-gold/90">Guild War analytics</p>
            <h2 className="mt-1 text-base font-semibold text-white">Contributor standings</h2>
          </div>
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gold/10 text-xl" aria-hidden="true">
            🏆
          </div>
        </div>

        {isLoading ? (
          <div className="mt-4 space-y-3" aria-label="Loading Guild War contributor standings">
            <SkeletonLoader variant="card" height="h-16" />
            <SkeletonLoader variant="card" height="h-24" />
          </div>
        ) : error ? (
          <div className="mt-4 rounded-xl border border-danger/25 bg-danger/5 px-3 py-3 text-xs text-mist" role="alert">
            {error}
          </div>
        ) : guild ? (
          <>
            <div className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-gold/20 bg-ink/45 px-3 py-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-white">{guild.guild_name} <span className="text-blue">[{guild.guild_tag}]</span></p>
                <p className="mt-1 text-[11px] text-mist">{guild.war_status} War · ends {new Date(`${guild.week_end}T23:59:59Z`).toLocaleDateString()}</p>
              </div>
              <span className="shrink-0 rounded-full border border-gold/25 bg-gold/10 px-2 py-1 text-xs font-semibold text-gold">
                {guild.guild_rank ? `#${guild.guild_rank}` : 'Unranked'}
              </span>
            </div>

            <div className="mt-3 grid grid-cols-3 gap-2" aria-label="Guild War contribution summary">
              <div className="rounded-xl border border-border/60 bg-ink/45 px-2.5 py-2.5">
                <p className="text-[10px] uppercase tracking-[0.12em] text-mist">Team score</p>
                <p className="mt-1 text-sm font-bold text-white">{formatPoints(guild.guild_score_points)}</p>
              </div>
              <div className="rounded-xl border border-border/60 bg-ink/45 px-2.5 py-2.5">
                <p className="text-[10px] uppercase tracking-[0.12em] text-mist">Contributed</p>
                <p className="mt-1 text-sm font-bold text-gold">{formatPoints(guild.guild_contribution_points)}</p>
              </div>
              <div className="rounded-xl border border-border/60 bg-ink/45 px-2.5 py-2.5">
                <p className="text-[10px] uppercase tracking-[0.12em] text-mist">Your rank</p>
                <p className="mt-1 text-sm font-bold text-blue">{myStanding ? `#${myStanding.contribution_rank}` : '—'}</p>
              </div>
            </div>

            <div className="mt-4 space-y-2" aria-label="Top Guild War contributors">
              <div className="flex items-center justify-between px-1">
                <p className="text-xs font-semibold text-white">Top contributors</p>
                {myStanding ? <p className="text-[11px] text-mist">You: {formatPoints(myStanding.contribution_points)} PTS</p> : null}
              </div>
              {standings.map((standing) => (
                <div
                  key={`${standing.war_id}-${standing.member_user_id}`}
                  className={`flex items-center gap-3 rounded-xl border px-3 py-2.5 ${
                    standing.is_current_user ? 'border-blue/35 bg-blue/10' : 'border-border/60 bg-ink/40'
                  }`}
                >
                  <span className={`w-5 text-center text-sm font-bold ${standing.contribution_rank <= 3 ? 'text-gold' : 'text-mist'}`}>
                    {standing.contribution_rank}
                  </span>
                  {standing.photo_url ? (
                    <img src={standing.photo_url} alt="" className="h-8 w-8 rounded-full border border-border/70 object-cover" />
                  ) : (
                    <div className="flex h-8 w-8 items-center justify-center rounded-full bg-slate/70 text-xs font-bold text-white" aria-hidden="true">
                      {standing.display_name.slice(0, 1).toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <p className="truncate text-sm font-medium text-white">{standing.display_name}</p>
                      {standing.role !== 'member' ? <span className="shrink-0 text-[10px] font-semibold text-gold">{roleLabel(standing.role)}</span> : null}
                    </div>
                    <p className="mt-0.5 text-[11px] text-mist">{formatPercent(standing.contribution_share)} of Guild contribution</p>
                  </div>
                  <p className="shrink-0 text-sm font-semibold text-gold">{formatPoints(standing.contribution_points)}</p>
                </div>
              ))}
            </div>
          </>
        ) : (
          <div className="mt-4 rounded-xl border border-border/60 bg-ink/45 px-3 py-3">
            <p className="text-sm font-medium text-white">No Guild War contribution yet</p>
            <p className="mt-1 text-xs leading-5 text-mist">Join a Guild and contribute to the current War to appear in authenticated team standings.</p>
          </div>
        )}

        <Link
          to="/guilds"
          onClick={() => haptics.selection()}
          className="mt-4 flex min-h-11 items-center justify-between rounded-xl border border-blue/25 bg-blue/10 px-3 text-sm font-semibold text-blue transition-colors hover:bg-blue/15 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue active:scale-[0.98]"
        >
          <span>Open Guild War Board</span>
          <span aria-hidden="true">→</span>
        </Link>
      </CardContent>
    </Card>
  );
};

export default GuildWarContributorCard;
