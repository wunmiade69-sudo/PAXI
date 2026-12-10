import { supabase } from '@lib/supabase/supabaseClient';
import type { UserProfile } from '../types/profile.types';

interface UserProfileRow {
  id: string;
  telegram_id: number;
  telegram_username: string | null;
  first_name: string | null;
  last_name: string | null;
  photo_url: string | null;
  language_code: string | null;
  is_banned: boolean;
  last_login_at: string | null;
  created_at: string;
}

function mapProfileRow(row: UserProfileRow): UserProfile {
  return {
    id: row.id,
    telegramId: row.telegram_id,
    telegramUsername: row.telegram_username,
    firstName: row.first_name,
    lastName: row.last_name,
    photoUrl: row.photo_url,
    languageCode: row.language_code,
    isBanned: row.is_banned,
    lastLoginAt: row.last_login_at,
    createdAt: row.created_at,
  };
}

/**
 * Loads the signed-in user's own profile. RLS scopes `users` to exactly
 * the caller's own row (via auth_user_id = auth.uid()), so no explicit
 * filter is required here - only one row can ever be visible.
 */
export async function getMyProfile(): Promise<UserProfile> {
  // Dev bypass
  if (import.meta.env.VITE_APP_ENV === 'development' && !window.Telegram?.WebApp?.initData) {
    return {
      id: 'dev-user',
      telegramId: 123456789,
      telegramUsername: 'DevPlayer',
      firstName: 'Dev',
      lastName: 'Player',
      photoUrl: null,
      languageCode: 'en',
      isBanned: false,
      lastLoginAt: new Date().toISOString(),
      createdAt: new Date().toISOString(),
    };
  }

  const { data, error } = await supabase
    .from('users')
    .select(
      'id, telegram_id, telegram_username, first_name, last_name, photo_url, language_code, is_banned, last_login_at, created_at',
    )
    .single();

  if (error || !data) {
    throw new Error(error?.message ?? 'Failed to load profile');
  }

  return mapProfileRow(data as UserProfileRow);
}
