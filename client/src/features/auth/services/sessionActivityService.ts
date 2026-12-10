import { supabase } from '@lib/supabase/supabaseClient';

/**
 * Updates last_seen_at on the given session row. Safe to call
 * frequently - RLS + the column-level grant on user_sessions ensure
 * this can only ever touch the caller's own row, and only this field
 * (plus logout_at/status for sign-out).
 */
export async function touchSession(sessionId: string): Promise<void> {
  if (import.meta.env.VITE_APP_ENV === 'development') return;
  const { error } = await supabase
    .from('user_sessions')
    .update({ last_seen_at: new Date().toISOString() })
    .eq('id', sessionId);

  if (error) {
    console.error('Failed to update session heartbeat', error);
  }
}
