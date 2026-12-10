// PAXI - Resolves the authenticated caller's public.users.id from their
// Supabase session JWT. Used by every privileged Edge Function (mining,
// and future check-in/tasks/spins/etc.) so that "who is making this
// request" always comes from a verified session - never from a body
// parameter a client could forge.
import { createClient } from 'npm:@supabase/supabase-js@2';

export async function getAuthenticatedUser(req: Request): Promise<{ id: string } | null> {
  const authHeader = req.headers.get('Authorization');
  if (!authHeader) return null;

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  if (!supabaseUrl || !anonKey) {
    throw new Error('SUPABASE_URL and SUPABASE_ANON_KEY must be set as function secrets');
  }

  // A user-scoped client (anon key + the caller's own Authorization
  // header) - RLS applies normally, so this can only ever read the
  // caller's own session/profile, never anyone else's.
  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: userData, error: userError } = await userClient.auth.getUser();
  if (userError || !userData.user) return null;

  const { data: profile, error: profileError } = await userClient
    .from('users')
    .select('id')
    .single();

  if (profileError || !profile) return null;

  return { id: profile.id as string };
}

export async function getAuthenticatedUserId(req: Request): Promise<string | null> {
  const user = await getAuthenticatedUser(req);
  return user?.id ?? null;
}
