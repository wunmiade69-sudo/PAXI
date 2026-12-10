import type { createSupabaseAdminClient } from './supabaseAdmin.ts';

type AdminClient = ReturnType<typeof createSupabaseAdminClient>;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Disable first, then revoke. A failed revocation must never reactivate access. */
export async function setAdminAccountActive(supabaseAdmin: AdminClient, adminUserId: string, isActive: boolean) {
  if (typeof adminUserId !== 'string' || !UUID_PATTERN.test(adminUserId) || typeof isActive !== 'boolean') {
    return { success: false, code: 'invalid_admin_id' };
  }

  const revokeSessions = async () => {
    try {
      const { error } = await supabaseAdmin.from('admin_sessions').delete().eq('admin_user_id', adminUserId);
      return !error;
    } catch {
      return false;
    }
  };

  // Clear stale tokens before reactivation too, including recovery from a
  // previous failed revocation. Never revive an old session by toggling active.
  if (isActive && !(await revokeSessions())) return { success: false, code: 'session_revocation_failed' };

  try {
    const { data, error } = await supabaseAdmin
      .from('admin_users')
      .update({ is_active: isActive })
      .eq('id', adminUserId)
      .select('id, is_active')
      .maybeSingle();
    if (error) return { success: false, code: 'update_failed' };
    if (!data) return { success: false, code: 'admin_not_found' };
    if (typeof data.id !== 'string' || data.id.toLowerCase() !== adminUserId.toLowerCase() || data.is_active !== isActive) {
      return { success: false, code: 'update_failed' };
    }
  } catch {
    return { success: false, code: 'update_failed' };
  }
  if (!isActive && !(await revokeSessions())) return { success: false, code: 'session_revocation_failed' };
  return { success: true, code: null };
}

/** Capture the deleted session's actor in the same statement as revocation. */
export async function logoutAdminSession(
  supabaseAdmin: AdminClient,
  sessionToken: string,
  context: { ipAddress: string | null; userAgent: string | null },
) {
  let session: { id: string; admin_user_id: string } | null;
  try {
    const { data, error } = await supabaseAdmin
      .from('admin_sessions')
      .delete()
      .eq('session_token', sessionToken)
      .select('id, admin_user_id')
      .maybeSingle();
    if (error) return { success: false, auditLogged: false };
    session = data;
  } catch {
    return { success: false, auditLogged: false };
  }
  // Repeated logout is harmless and must not invent another audit actor.
  if (!session) return { success: true, auditLogged: false };

  try {
    const { error: auditError } = await supabaseAdmin.from('audit_logs').insert({
      actor_type: 'admin',
      actor_id: session.admin_user_id,
      action: 'admin.logout',
      entity_type: 'admin_sessions',
      entity_id: session.id,
      ip_address: context.ipAddress,
      user_agent: context.userAgent,
    });
    if (!auditError) return { success: true, auditLogged: true };
  } catch {
    // Revocation has already succeeded. Audit transport errors cannot undo it.
  }
  console.error('Admin session revoked, but logout audit write failed');
  return { success: true, auditLogged: false };
}
