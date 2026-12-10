import { callAdminFunction } from './adminFunctionClient';
export interface AdminBroadcast {
  id: string;
  title: string;
  body: string;
  audience: 'all' | 'vip_only';
  status: 'draft' | 'scheduled' | 'sent' | 'failed';
  sentAt: string | null;
  createdAt: string;
}

async function callFunction(body: Record<string, unknown>): Promise<any> {
  return callAdminFunction<any>('send-admin-broadcast', body);
}

function mapRow(row: any): AdminBroadcast {
  return {
    id: row.id,
    title: row.title,
    body: row.body,
    audience: row.audience,
    status: row.status,
    sentAt: row.sent_at,
    createdAt: row.created_at,
  };
}

export async function listBroadcasts(sessionToken: string): Promise<AdminBroadcast[]> {
  const data = await callFunction({ sessionToken, mode: 'list' });
  return (data.broadcasts ?? []).map(mapRow);
}

export async function createBroadcast(
  sessionToken: string,
  params: { title: string; body: string; audience: 'all' | 'vip_only' },
): Promise<AdminBroadcast> {
  const data = await callFunction({ sessionToken, mode: 'create', broadcast: params });
  return mapRow(data.broadcast);
}

export async function sendBroadcast(sessionToken: string, broadcastId: string): Promise<string> {
  const data = await callFunction({ sessionToken, mode: 'send', broadcastId });
  return data.message as string;
}
