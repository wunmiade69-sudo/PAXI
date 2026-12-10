// PAXI - Service-role Supabase client for Edge Functions.
// Uses the service role key (bypasses RLS) - this must only ever run
// server-side, never be imported into client code.
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';

export function createSupabaseAdminClient(): SupabaseClient {
  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');

  if (!supabaseUrl || !serviceRoleKey) {
    throw new Error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set as function secrets');
  }

  return createClient(supabaseUrl, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}
