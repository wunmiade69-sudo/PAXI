import { callAdminFunction } from './adminFunctionClient';

export interface AdminAuditLog {
  id: string;
  actorType: string;
  actorId: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  beforeData: unknown;
  afterData: unknown;
  createdAt: string;
}

export async function listAuditLogs(
  sessionToken: string,
  filters?: { entityType?: string; actorType?: string },
): Promise<AdminAuditLog[]> {
  const data = await callAdminFunction<any>('admin-audit-logs', { sessionToken, ...filters });
  return (data.logs ?? []).map((row: any) => ({
    id: row.id,
    actorType: row.actor_type,
    actorId: row.actor_id,
    action: row.action,
    entityType: row.entity_type,
    entityId: row.entity_id,
    beforeData: row.before_data,
    afterData: row.after_data,
    createdAt: row.created_at,
  }));
}
