import type { createSupabaseAdminClient } from './supabaseAdmin.ts';

type AdminClient = ReturnType<typeof createSupabaseAdminClient>;
export type AdminPermissions = Record<string, Record<string, boolean>>;

export interface ValidatedAdminSession {
  id: string;
  admin_user_id: string;
  expires_at: string;
  admin_users: {
    id: string;
    user_id: string;
    role_id: string;
    is_active: true;
    admin_roles: { permissions: AdminPermissions };
  };
}

const invalidSession = () => ({
  data: null,
  error: { code: 'invalid_session', message: 'Invalid or expired admin session' },
});

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** Resolve current account status and permissions on every privileged request. */
export async function validateAdminSession(
  supabaseAdmin: AdminClient,
  sessionToken: unknown,
  now = Date.now(),
): Promise<{ data: ValidatedAdminSession | null; error: { code: string; message: string } | null }> {
  if (typeof sessionToken !== 'string' || !sessionToken.trim() || sessionToken.length > 512 || !Number.isFinite(now)) {
    return invalidSession();
  }

  try {
    // Deliberately do not select the bearer token, request metadata, or a cached
    // permission snapshot. An inactive/missing account or role must fail closed.
    const { data, error } = await supabaseAdmin
      .from('admin_sessions')
      .select('id, admin_user_id, expires_at, admin_users!inner(id, user_id, role_id, is_active, admin_roles!inner(permissions))')
      .eq('session_token', sessionToken)
      .gt('expires_at', new Date(now).toISOString())
      .eq('admin_users.is_active', true)
      .maybeSingle();

    if (error || !isRecord(data) || !isRecord(data.admin_users)) return invalidSession();
    const admin = data.admin_users;
    const expiresAt = typeof data.expires_at === 'string' ? Date.parse(data.expires_at) : NaN;
    if (
      typeof data.id !== 'string' || !data.id ||
      typeof data.admin_user_id !== 'string' || !data.admin_user_id ||
      admin.id !== data.admin_user_id || admin.is_active !== true ||
      typeof admin.user_id !== 'string' || !admin.user_id ||
      typeof admin.role_id !== 'string' || !admin.role_id ||
      !isRecord(admin.admin_roles) || !Number.isFinite(expiresAt) || expiresAt <= now
    ) return invalidSession();

    const rawPermissions = admin.admin_roles.permissions;
    if (rawPermissions !== null && !isRecord(rawPermissions)) return invalidSession();
    const permissions: AdminPermissions = Object.create(null);
    for (const [domain, actions] of Object.entries(rawPermissions ?? {})) {
      if (!isRecord(actions)) return invalidSession();
      const checkedActions: Record<string, boolean> = Object.create(null);
      for (const [action, allowed] of Object.entries(actions)) {
        if (typeof allowed !== 'boolean') return invalidSession();
        checkedActions[action] = allowed;
      }
      permissions[domain] = checkedActions;
    }

    return {
      data: {
        id: data.id,
        admin_user_id: data.admin_user_id,
        expires_at: data.expires_at as string,
        admin_users: {
          id: data.admin_user_id,
          user_id: admin.user_id,
          role_id: admin.role_id,
          is_active: true,
          admin_roles: { permissions },
        },
      },
      error: null,
    };
  } catch {
    // Never include the supplied token or raw database error in diagnostics.
    return invalidSession();
  }
}
