// PAXI - POST /functions/v1/admin-team
//
// Request: { sessionToken, mode: 'list'|'list_roles'|'invite'|'update_role'|'set_active' }
//
// invite body: { invite: { method: 'telegram', telegramId, name?, roleId } }
// Retired email/password invitations return 410 without provisioning accounts.
// update_role body: { adminUserId, roleId }
// set_active body: { adminUserId, isActive }
import { createSupabaseAdminClient } from '../_shared/supabaseAdmin.ts';
import { corsHeaders } from '../_shared/cors.ts';
import { validateAdminSession } from '../_shared/adminSession.ts';
import type { AdminPermissions } from '../_shared/adminSession.ts';
import { setAdminAccountActive } from '../_shared/adminSessionLifecycle.ts';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

interface TeamRole {
  id: string;
  name: string;
  permissions: AdminPermissions;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function parseTelegramId(value: unknown): number | null {
  if (typeof value === 'number') return Number.isSafeInteger(value) && value > 0 ? value : null;
  if (typeof value !== 'string') return null;
  const digits = value.trim();
  if (!/^[1-9]\d{0,15}$/.test(digits)) return null;
  const telegramId = Number(digits);
  return Number.isSafeInteger(telegramId) && telegramId > 0 ? telegramId : null;
}

function parseTeamRole(value: unknown, roleId: string): TeamRole | null {
  if (!isRecord(value) || typeof value.id !== 'string' || value.id.toLowerCase() !== roleId.toLowerCase() ||
      typeof value.name !== 'string' || !value.name.trim()) return null;
  if (value.permissions !== null && !isRecord(value.permissions)) return null;
  const permissions: AdminPermissions = Object.create(null);
  for (const [domain, actions] of Object.entries(value.permissions ?? {})) {
    if (!isRecord(actions)) return null;
    const checkedActions: Record<string, boolean> = Object.create(null);
    for (const [action, allowed] of Object.entries(actions)) {
      if (typeof allowed !== 'boolean') return null;
      checkedActions[action] = allowed;
    }
    permissions[domain] = checkedActions;
  }
  return { id: value.id, name: value.name, permissions };
}

async function loadTeamRole(supabaseAdmin: ReturnType<typeof createSupabaseAdminClient>, roleId: string): Promise<TeamRole | null> {
  try {
    const { data, error } = await supabaseAdmin.from('admin_roles').select('id, name, permissions').eq('id', roleId).maybeSingle();
    return error ? null : parseTeamRole(data, roleId);
  } catch {
    return null;
  }
}

function canAssignRole(caller: TeamRole, role: TeamRole): boolean {
  // SQL defines this one designated top-level role, but no numeric hierarchy.
  // Delegated team managers may grant only capabilities they currently hold,
  // and must never grant or take over the existing Super Admin role.
  if (caller.name === 'Super Admin') return true;
  if (role.name === 'Super Admin') return false;
  return Object.entries(role.permissions).every(([domain, actions]) =>
    Object.entries(actions).every(([action, allowed]) => !allowed || caller.permissions[domain]?.[action] === true));
}

async function loadTeamTarget(supabaseAdmin: ReturnType<typeof createSupabaseAdminClient>, adminUserId: string) {
  try {
    const { data, error } = await supabaseAdmin
      .from('admin_users')
      .select('id, role_id, admin_roles(id, name, permissions)')
      .eq('id', adminUserId)
      .maybeSingle();
    if (error) return { data: null, code: 'role_lookup_failed', status: 500 };
    if (!data) return { data: null, code: 'admin_not_found', status: 404 };
    const role = typeof data.role_id === 'string' ? parseTeamRole(data.admin_roles, data.role_id) : null;
    if (typeof data.id !== 'string' || data.id.toLowerCase() !== adminUserId.toLowerCase() || !role) {
      return { data: null, code: 'role_assignment_denied', status: 403 };
    }
    return { data: { id: data.id as string, role_id: data.role_id as string, role }, code: null, status: 200 };
  } catch {
    return { data: null, code: 'role_lookup_failed', status: 500 };
  }
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });
  if (req.method !== 'POST') return jsonResponse({ error: 'Method not allowed', code: 'method_not_allowed' }, 405);

  const supabaseAdmin = createSupabaseAdminClient();

  let body: any;
  try {
    body = await req.json();
  } catch {
    return jsonResponse({ error: 'Invalid request body', code: 'invalid_body' }, 400);
  }
  if (body === null || typeof body !== 'object' || Array.isArray(body)) return jsonResponse({ error: 'Invalid request body', code: 'invalid_body' }, 400);

  const { sessionToken, mode } = body;
  if (!sessionToken || !mode) {
    return jsonResponse({ error: 'sessionToken and mode are required', code: 'missing_fields' }, 400);
  }

  const { data: adminSession, error: sessionError } = await validateAdminSession(supabaseAdmin, sessionToken);

  if (sessionError || !adminSession) {
    return jsonResponse({ error: 'Invalid or expired admin session', code: 'invalid_session' }, 401);
  }

  const permissions = adminSession.admin_users.admin_roles.permissions?.team_management ?? {};
  const auditLog = async (action: string, afterData: unknown) => {
    await supabaseAdmin.from('audit_logs').insert({
      actor_type: 'admin',
      actor_id: adminSession.admin_user_id,
      action,
      entity_type: 'admin_users',
      after_data: afterData,
      ip_address: req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? null,
      user_agent: req.headers.get('user-agent') ?? null,
    });
  };

  if (mode === 'list') {
    if (!permissions.view) return jsonResponse({ error: 'Permission denied', code: 'permission_denied' }, 403);
    const { data, error } = await supabaseAdmin
      .from('admin_users')
      .select('id, email, is_active, last_login_at, created_at, role_id, admin_roles(name), user:users!admin_users_user_id_fkey(telegram_id, telegram_username, first_name)')
      .order('created_at', { ascending: true });
    if (error) return jsonResponse({ error: error.message, code: 'list_failed' }, 400);
    return jsonResponse({ team: data ?? [] });
  }

  if (mode === 'list_roles') {
    if (!permissions.view) return jsonResponse({ error: 'Permission denied', code: 'permission_denied' }, 403);
    const { data, error } = await supabaseAdmin.from('admin_roles').select('id, name, description').order('name');
    if (error) return jsonResponse({ error: error.message, code: 'list_failed' }, 400);
    return jsonResponse({ roles: data ?? [] });
  }

  if (mode === 'invite') {
    if (!permissions.add_members) {
      return jsonResponse({ error: 'Permission denied', code: 'permission_denied' }, 403);
    }
    const invite = body.invite;
    if (!isRecord(invite)) {
      return jsonResponse({ error: 'A Telegram invitation is required', code: 'invalid_invite' }, 400);
    }
    if (invite.method === 'email') {
      return jsonResponse({ error: 'Email/password invitations are retired. Invite by Telegram ID instead.', code: 'email_invite_retired' }, 410);
    }
    if (invite.method !== 'telegram') {
      return jsonResponse({ error: 'Only Telegram invitations are supported', code: 'unknown_method' }, 400);
    }
    if (!invite.roleId) {
      return jsonResponse({ error: 'roleId is required', code: 'missing_fields' }, 400);
    }
    if (typeof invite.roleId !== 'string' || !UUID_PATTERN.test(invite.roleId)) {
      return jsonResponse({ error: 'Invalid role identifier', code: 'invalid_role_id' }, 400);
    }
    const telegramId = parseTelegramId(invite.telegramId);
    if (telegramId === null) {
      return jsonResponse({ error: 'telegramId must be a positive safe integer or decimal digit string', code: 'invalid_telegram_id' }, 400);
    }
    const [callerRole, assignedRole] = await Promise.all([
      loadTeamRole(supabaseAdmin, adminSession.admin_users.role_id),
      loadTeamRole(supabaseAdmin, invite.roleId),
    ]);
    if (!callerRole || callerRole.permissions.team_management?.add_members !== true ||
        !assignedRole || !canAssignRole(callerRole, assignedRole)) {
      return jsonResponse({ error: 'This role cannot be assigned by your account', code: 'role_assignment_denied' }, 403);
    }

    let userId: string;
    const { data: existingUser, error: userLookupError } = await supabaseAdmin
      .from('users')
      .select('id')
      .eq('telegram_id', telegramId)
      .maybeSingle();
    if (userLookupError) {
      return jsonResponse({ error: 'Unable to resolve Telegram account', code: 'user_lookup_failed' }, 500);
    }

    if (existingUser) {
      userId = existingUser.id;
    } else {
      const { data: newUser, error: userError } = await supabaseAdmin
        .from('users')
        .insert({ telegram_id: telegramId, first_name: typeof invite.name === 'string' ? invite.name : 'Team Member' })
        .select('id')
        .single();
      if (userError || !newUser) {
        return jsonResponse({ error: userError?.message ?? 'Failed to create user', code: 'user_create_failed' }, 400);
      }
      userId = newUser.id;
    }

    const { error: adminInsertError } = await supabaseAdmin.from('admin_users').insert({
      user_id: userId,
      role_id: assignedRole.id,
      is_active: true,
    });
    if (adminInsertError) {
      return jsonResponse({ error: adminInsertError.message, code: 'admin_create_failed' }, 400);
    }

    await auditLog('team_management.invite', { method: invite.method, roleId: assignedRole.id });
    return jsonResponse({ success: true });
  }

  if (mode === 'update_role') {
    if (!permissions.assign_roles) {
      return jsonResponse({ error: 'Permission denied', code: 'permission_denied' }, 403);
    }
    if (!body.adminUserId || !body.roleId) {
      return jsonResponse({ error: 'adminUserId and roleId are required', code: 'missing_fields' }, 400);
    }
    if (typeof body.adminUserId !== 'string' || !UUID_PATTERN.test(body.adminUserId) ||
        typeof body.roleId !== 'string' || !UUID_PATTERN.test(body.roleId)) {
      return jsonResponse({ error: 'Invalid administrator or role identifier', code: 'invalid_identifier' }, 400);
    }
    if (body.adminUserId.toLowerCase() === adminSession.admin_user_id.toLowerCase()) {
      return jsonResponse({ error: "You can't change your own role", code: 'cannot_change_own_role' }, 403);
    }
    const [callerRole, assignedRole] = await Promise.all([
      loadTeamRole(supabaseAdmin, adminSession.admin_users.role_id),
      loadTeamRole(supabaseAdmin, body.roleId),
    ]);
    if (!callerRole || callerRole.permissions.team_management?.assign_roles !== true ||
        !assignedRole || !canAssignRole(callerRole, assignedRole)) {
      return jsonResponse({ error: 'This role cannot be assigned by your account', code: 'role_assignment_denied' }, 403);
    }
    const targetResult = await loadTeamTarget(supabaseAdmin, body.adminUserId);
    if (!targetResult.data) return jsonResponse({ error: 'Unable to resolve target administrator', code: targetResult.code }, targetResult.status);
    const target = targetResult.data;
    if (!canAssignRole(callerRole, target.role)) {
      return jsonResponse({ error: 'This administrator is outside your role-assignment authority', code: 'role_assignment_denied' }, 403);
    }
    const { data: updated, error } = await supabaseAdmin
      .from('admin_users')
      .update({ role_id: assignedRole.id })
      .eq('id', target.id)
      .eq('role_id', target.role_id)
      .select('id, role_id')
      .maybeSingle();
    if (error) return jsonResponse({ error: error.message, code: 'update_failed' }, 400);
    if (!updated || updated.id !== target.id || updated.role_id !== assignedRole.id) {
      return jsonResponse({ error: 'Administrator role changed during review; reload and try again', code: 'role_update_conflict' }, 409);
    }
    await auditLog('team_management.update_role', { adminUserId: target.id, roleId: assignedRole.id });
    return jsonResponse({ success: true });
  }

  if (mode === 'set_active') {
    if (!permissions.remove_members) {
      return jsonResponse({ error: 'Permission denied', code: 'permission_denied' }, 403);
    }
    if (typeof body.adminUserId !== 'string' || !body.adminUserId || typeof body.isActive !== 'boolean') {
      return jsonResponse({ error: 'adminUserId and isActive are required', code: 'missing_fields' }, 400);
    }
    if (body.adminUserId.toLowerCase() === adminSession.admin_user_id.toLowerCase() && body.isActive === false) {
      return jsonResponse({ error: "You can't deactivate your own account", code: 'cannot_self_deactivate' }, 400);
    }
    if (!UUID_PATTERN.test(body.adminUserId)) return jsonResponse({ error: 'Invalid administrator identifier', code: 'invalid_admin_id' }, 400);
    const callerRole = await loadTeamRole(supabaseAdmin, adminSession.admin_users.role_id);
    if (!callerRole || callerRole.permissions.team_management?.remove_members !== true) {
      return jsonResponse({ error: 'This administrator is outside your account-management authority', code: 'role_assignment_denied' }, 403);
    }
    const targetResult = await loadTeamTarget(supabaseAdmin, body.adminUserId);
    if (!targetResult.data) return jsonResponse({ error: 'Unable to resolve target administrator', code: targetResult.code }, targetResult.status);
    if (!canAssignRole(callerRole, targetResult.data.role)) {
      return jsonResponse({ error: 'This administrator is outside your account-management authority', code: 'role_assignment_denied' }, 403);
    }
    const targetAdminId = targetResult.data.id;
    const result = await setAdminAccountActive(supabaseAdmin, targetAdminId, body.isActive);
    if (!result.success) {
      const status = result.code === 'admin_not_found' ? 404 : result.code === 'invalid_admin_id' ? 400 : 500;
      return jsonResponse({ error: 'Account status or session revocation could not be completed. An inactive account remains blocked.', code: result.code }, status);
    }
    await auditLog('team_management.set_active', { adminUserId: targetAdminId, isActive: body.isActive });
    return jsonResponse({ success: true });
  }

  return jsonResponse({ error: 'Unknown mode', code: 'unknown_mode' }, 400);
});
