import { useEffect, useState } from 'react';
import { Card, CardContent, Badge } from '@/shared/components/ui';
import { useAdminStore } from '@stores/adminStore';
import { listAuditLogs, type AdminAuditLog } from '../../services/auditLogsAdminService';

const ACTOR_BADGE: Record<string, any> = { admin: 'info', user: 'default', system: 'secondary' };

export default function AuditLogsSection() {
  const sessionToken = useAdminStore((s) => s.sessionToken);
  const [logs, setLogs] = useState<AdminAuditLog[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  useEffect(() => {
    if (!sessionToken) return;
    setIsLoading(true);
    listAuditLogs(sessionToken)
      .then(setLogs)
      .catch((err) => setError(err.message || 'Failed to load audit logs'))
      .finally(() => setIsLoading(false));
  }, [sessionToken]);

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-lg font-semibold text-white">📜 Audit Logs</h3>
        <p className="text-sm text-mist">
          Every admin action across this panel — withdrawals reviewed, prices changed, team
          members invited, users banned — writes here automatically. Tap an entry to see the
          before/after data.
        </p>
      </div>

      {error && <div className="rounded-lg border border-red-700 bg-red-950/40 p-3 text-sm text-red-300">{error}</div>}

      {isLoading ? (
        <p className="text-sm text-mist">Loading…</p>
      ) : logs.length === 0 ? (
        <p className="text-sm text-mist">No audit log entries yet.</p>
      ) : (
        <div className="space-y-2">
          {logs.map((log) => (
            <Card key={log.id} variant="default" padding="sm">
              <CardContent
                className="cursor-pointer"
                onClick={() => setExpandedId(expandedId === log.id ? null : log.id)}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-medium text-paper">{log.action}</p>
                    <p className="text-xs text-mist">
                      {log.entityType}{log.entityId ? ` · ${log.entityId.slice(0, 8)}…` : ''} ·{' '}
                      {new Date(log.createdAt).toLocaleString()}
                    </p>
                  </div>
                  <Badge variant={ACTOR_BADGE[log.actorType] ?? 'default'} size="sm">{log.actorType}</Badge>
                </div>
                {expandedId === log.id && Boolean(log.beforeData || log.afterData) && (
                  <pre className="mt-2 max-h-64 overflow-auto rounded-lg bg-slate-950/60 p-3 text-[11px] text-slate-300">
                    {JSON.stringify({ before: log.beforeData, after: log.afterData }, null, 2)}
                  </pre>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
