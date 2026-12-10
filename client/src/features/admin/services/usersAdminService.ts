import { callAdminFunction } from './adminFunctionClient';
export interface AdminUserRow {
  id: string;
  telegramId: string;
  telegramUsername: string | null;
  firstName: string | null;
  lastName: string | null;
  isBanned: boolean;
  bannedReason: string | null;
  bannedAt: string | null;
  lastLoginAt: string | null;
  createdAt: string;
}

async function callFunction(body: Record<string, unknown>): Promise<any> {
  return callAdminFunction<any>('admin-users', body);
}

function mapUser(row: any): AdminUserRow {
  return {
    id: row.id,
    telegramId: String(row.telegram_id),
    telegramUsername: row.telegram_username,
    firstName: row.first_name,
    lastName: row.last_name,
    isBanned: row.is_banned,
    bannedReason: row.banned_reason,
    bannedAt: row.banned_at,
    lastLoginAt: row.last_login_at,
    createdAt: row.created_at,
  };
}

export async function listUsers(sessionToken: string, search?: string): Promise<AdminUserRow[]> {
  const data = await callFunction({ sessionToken, mode: 'list', search });
  return (data.users ?? []).map(mapUser);
}

export async function banUser(sessionToken: string, userId: string, reason: string): Promise<void> {
  await callFunction({ sessionToken, mode: 'ban', userId, reason });
}

export async function unbanUser(sessionToken: string, userId: string): Promise<void> {
  await callFunction({ sessionToken, mode: 'unban', userId });
}
