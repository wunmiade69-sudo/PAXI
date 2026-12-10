import React, { useEffect, useState } from 'react';
import { Card, CardContent, Button, Input, Badge } from '@/shared/components/ui';
import { useAdminStore } from '@stores/adminStore';
import { listUsers, banUser, unbanUser, type AdminUserRow } from '../../services/usersAdminService';

export default function UsersSection() {
  const sessionToken = useAdminStore((s) => s.sessionToken);
  const canBan = useAdminStore((s) => s.hasPermission('users', 'ban'));
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [banReasonDrafts, setBanReasonDrafts] = useState<Record<string, string>>({});

  const load = async (term?: string) => {
    if (!sessionToken) return;
    setIsLoading(true);
    setError(null);
    try {
      setUsers(await listUsers(sessionToken, term));
    } catch (err: any) {
      setError(err.message || 'Failed to load users');
    }
    setIsLoading(false);
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionToken]);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    load(search.trim() || undefined);
  };

  const handleBan = async (user: AdminUserRow) => {
    if (!sessionToken || !canBan) return;
    setBusyId(user.id);
    setError(null);
    try {
      await banUser(sessionToken, user.id, banReasonDrafts[user.id] || 'Banned by admin');
      await load(search.trim() || undefined);
    } catch (err: any) {
      setError(err.message || 'Failed to ban user');
    }
    setBusyId(null);
  };

  const handleUnban = async (user: AdminUserRow) => {
    if (!sessionToken || !canBan) return;
    setBusyId(user.id);
    setError(null);
    try {
      await unbanUser(sessionToken, user.id);
      await load(search.trim() || undefined);
    } catch (err: any) {
      setError(err.message || 'Failed to unban user');
    }
    setBusyId(null);
  };

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-lg font-semibold text-white">👥 Users</h3>
        <p className="text-sm text-mist">Search by Telegram ID, username, or name. Ban stops a user from using the app; unban restores access.</p>
      </div>

      <form onSubmit={handleSearch} className="flex gap-2">
        <Input placeholder="Search users…" value={search} onChange={(e) => setSearch(e.target.value)} />
        <Button type="submit" variant="secondary">Search</Button>
      </form>
      {!canBan && <p className="text-sm text-mist">Read-only: users.ban permission is required to ban or unban accounts.</p>}

      {error && <div className="rounded-lg border border-red-700 bg-red-950/40 p-3 text-sm text-red-300">{error}</div>}

      {isLoading ? (
        <p className="text-sm text-mist">Loading…</p>
      ) : users.length === 0 ? (
        <p className="text-sm text-mist">No users found.</p>
      ) : (
        <div className="space-y-2">
          {users.map((user) => (
            <Card key={user.id} variant="default" padding="md">
              <CardContent className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="font-medium text-paper">
                      {user.firstName} {user.lastName} {user.telegramUsername && <span className="text-mist">@{user.telegramUsername}</span>}
                    </p>
                    <p className="text-xs text-mist">
                      TG: {user.telegramId} · joined {new Date(user.createdAt).toLocaleDateString()}
                      {user.lastLoginAt && ` · last active ${new Date(user.lastLoginAt).toLocaleDateString()}`}
                    </p>
                    {user.isBanned && user.bannedReason && (
                      <p className="text-xs text-danger">Banned: {user.bannedReason}</p>
                    )}
                  </div>
                  <Badge variant={user.isBanned ? 'danger' : 'success'} size="sm">
                    {user.isBanned ? 'Banned' : 'Active'}
                  </Badge>
                </div>

                {user.isBanned ? (
                  <Button variant="secondary" size="sm" disabled={!canBan} isLoading={busyId === user.id} onClick={() => handleUnban(user)}>
                    Unban
                  </Button>
                ) : (
                  <div className="flex gap-2">
                    <Input
                      placeholder="Ban reason"
                      disabled={!canBan}
                      value={banReasonDrafts[user.id] ?? ''}
                      onChange={(e) => setBanReasonDrafts((p) => ({ ...p, [user.id]: e.target.value }))}
                    />
                    <Button variant="danger" size="sm" disabled={!canBan} isLoading={busyId === user.id} onClick={() => handleBan(user)}>
                      Ban
                    </Button>
                  </div>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
