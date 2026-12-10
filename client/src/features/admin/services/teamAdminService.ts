import { callAdminFunction } from './adminFunctionClient';
export interface AdminTeamMember {
  adminUserId: string;
  email: string | null;
  roleId: string;
  roleName: string;
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  telegramId: string | null;
  telegramUsername: string | null;
  firstName: string | null;
}

export interface AdminRole {
  id: string;
  name: string;
  description: string;
}

async function callFunction(body: Record<string, unknown>): Promise<any> {
  return callAdminFunction<any>('admin-team', body);
}

function mapMember(row: any): AdminTeamMember {
  return {
    adminUserId: row.id,
    email: row.email,
    roleId: row.role_id,
    roleName: row.admin_roles?.name ?? 'Unknown',
    isActive: row.is_active,
    lastLoginAt: row.last_login_at,
    createdAt: row.created_at,
    telegramId: row.user?.telegram_id ? String(row.user.telegram_id) : null,
    telegramUsername: row.user?.telegram_username ?? null,
    firstName: row.user?.first_name ?? null,
  };
}

export async function listTeam(sessionToken: string): Promise<AdminTeamMember[]> {
  const data = await callFunction({ sessionToken, mode: 'list' });
  return (data.team ?? []).map(mapMember);
}

export async function listAdminRoles(sessionToken: string): Promise<AdminRole[]> {
  const data = await callFunction({ sessionToken, mode: 'list_roles' });
  return data.roles ?? [];
}

export async function inviteByTelegram(
  sessionToken: string,
  params: { telegramId: string; name?: string; roleId: string },
): Promise<void> {
  await callFunction({
    sessionToken,
    mode: 'invite',
    invite: { method: 'telegram', ...params },
  });
}

export async function updateTeamMemberRole(sessionToken: string, adminUserId: string, roleId: string): Promise<void> {
  await callFunction({ sessionToken, mode: 'update_role', adminUserId, roleId });
}

export async function setTeamMemberActive(sessionToken: string, adminUserId: string, isActive: boolean): Promise<void> {
  await callFunction({ sessionToken, mode: 'set_active', adminUserId, isActive });
}
