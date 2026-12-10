import { createClient } from '@supabase/supabase-js';
import { env } from '@config/env';
import type { Database } from './database.types';

/**
 * PAXI - Supabase client singleton (lib layer).
 *
 * This is infrastructure only: it configures *how* the app talks to
 * Supabase. It contains no business logic and no table-specific queries.
 * Feature Services (in `src/services/**` and `src/features/*\/services`)
 * import `supabase` from here to perform reads/writes.
 *
 * `database.types.ts` is generated from the linked live PAXI Supabase schema.
 * Regenerate it after applying production migrations so table, RPC, enum, and
 * relation contracts are checked at compile time rather than failing in-app.
 */
export const supabase = createClient<Database>(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_ANON_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: false,
  },
});
