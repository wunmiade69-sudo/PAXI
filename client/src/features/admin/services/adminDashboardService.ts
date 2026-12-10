import { env } from '@config/env';
import { useAdminStore } from '@stores/adminStore';

export interface AdminDashboardSummary {
  totalUsers: number;
  activeUsers: number;
  dailyActiveUsers: number;
  vipUsers: number;
  totalWallets: number;
  totalGuilds: number;
  totalGuildMembers: number;
  activeGuildWars: number;
  pendingBroadcasts: number;
  auditEvents: number;
  generatedAt: string;
}

function functionHeaders(): HeadersInit {
  return {
    'Content-Type': 'application/json',
    apikey: env.VITE_SUPABASE_ANON_KEY,
    Authorization: `Bearer ${env.VITE_SUPABASE_ANON_KEY}`,
  };
}

export async function getAdminDashboardSummary(): Promise<AdminDashboardSummary> {
  const sessionToken = useAdminStore.getState().sessionToken;
  if (!sessionToken) throw new Error('Admin session is missing or expired.');

  const response = await fetch(`${env.VITE_API_BASE_URL.replace(/\/$/, '')}/admin-dashboard-summary`, {
    method: 'POST',
    headers: functionHeaders(),
    body: JSON.stringify({ sessionToken }),
  });

  const payload = (await response.json().catch(() => null)) as
    | { summary?: AdminDashboardSummary; error?: string }
    | null;

  if (!response.ok || !payload?.summary) {
    throw new Error(payload?.error || 'The live admin dashboard summary could not be loaded.');
  }

  return payload.summary;
}
