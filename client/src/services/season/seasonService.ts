import { supabase } from '@lib/supabase/supabaseClient';
import type { Season } from './season.types';

interface SeasonRow {
  id: string;
  season_number: number;
  name: string;
  starts_at: string;
  ends_at: string | null;
  status: 'upcoming' | 'active' | 'completed';
}

function mapSeasonRow(row: SeasonRow): Season {
  return {
    id: row.id,
    seasonNumber: row.season_number,
    name: row.name,
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    status: row.status,
  };
}

/**
 * Loads the currently active season, or null if none is active. Placed
 * in the cross-cutting `services/` layer (not a feature folder) since
 * seasons are referenced by many features (mining, lucky draw, jackpot,
 * tasks) rather than owned by one.
 */
export async function getActiveSeason(): Promise<Season | null> {
  // Dev bypass
  if (import.meta.env.VITE_APP_ENV === 'development' && !window.Telegram?.WebApp?.initData) {
    return {
      id: 'dev-season',
      seasonNumber: 1,
      name: 'Alpha Season',
      startsAt: new Date().toISOString(),
      endsAt: null,
      status: 'active',
    };
  }

  const { data, error } = await supabase
    .from('seasons')
    .select('id, season_number, name, starts_at, ends_at, status')
    .eq('is_active', true)
    .order('season_number', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    throw new Error(error.message);
  }

  return data ? mapSeasonRow(data as SeasonRow) : null;
}
