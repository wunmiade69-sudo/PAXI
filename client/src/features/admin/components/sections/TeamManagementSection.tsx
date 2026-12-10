import { useEffect, useState } from 'react';
import { Card, CardContent, Button, Input, Select, Badge } from '@/shared/components/ui';
import { useAdminStore } from '@stores/adminStore';
import {
  listTeam,
  listAdminRoles,
  inviteByTelegram,
  updateTeamMemberRole,
  setTeamMemberActive,
  type AdminTeamMember,
  type AdminRole,
} from '../../services/teamAdminService';
import { getAdminFunctionErrorCode } from '../../services/adminFunctionClient';

function isSelf(member: AdminTeamMember, currentAdminUserId: string | undefined): boolean {
  if (!currentAdminUserId) return false;
  return member.adminUserId.toLowerCase() === currentAdminUserId.toLowerCase();
}

/** Maps backend team error codes to clear, actionable administrator feedback. */
function formatTeamError(error: unknown, fallback: string): string {
  const code = getAdminFunctionErrorCode(error);
  const message = error instanceof Error ? error.message : '';
  switch (code) {
    case 'cannot_change_own_role':
      return 'You cannot change your own role. Ask another administrator to change it for you.';
    case 'cannot_self_deactivate':
      return 'You cannot deactivate your own account. Ask another administrator to do it.';
    case 'role_update_conflict':
      return 'This member’s role changed while you were reviewing it. Refresh the team list and try again.';
    case 'role_assignment_denied':
      return 'You are not allowed to assign that role or change this member. Only roles within your authority can be granted; ask a Super Admin if more access is needed.';
    default:
      // Text fallback covers deployments that do not surface a machine code.
      if (/cannot change your own role/i.test(message)) {
        return 'You cannot change your own role. Ask another administrator to change it for you.';
      }
      if (/cannot.*deactivate your own|can't deactivate your own/i.test(message)) {
        return 'You cannot deactivate your own account. Ask another administrator to do it.';
      }
      if (/changed during review/i.test(message)) {
        return 'This member’s role changed while you were reviewing it. Refresh the team list and try again.';
      }
      if (/outside your.*authority|role cannot be assigned/i.test(message)) {
        return 'You are not allowed to assign that role or change this member. Only roles within your authority can be granted; ask a Super Admin if more access is needed.';
      }
      return message || fallback;
  }
}

export default function TeamManagementSection() {
  const sessionToken = useAdminStore((s) => s.sessionToken);
  const currentAdminUserId = useAdminStore((s) => s.adminSession?.adminUserId);
  const canView = useAdminStore((s) => s.hasPermission('team_management', 'view'));
  const canInvite = useAdminStore((s) => s.hasPermission('team_management', 'add_members'));
  const canAssignRoles = useAdminStore((s) => s.hasPermission('team_management', 'assign_roles'));
  const canSetActive = useAdminStore((s) => s.hasPermission('team_management', 'remove_members'));

  const [team, setTeam] = useState<AdminTeamMember[]>([]);
  const [roles, setRoles] = useState<AdminRole[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [inviteName, setInviteName] = useState('');
  const [inviteTelegramId, setInviteTelegramId] = useState('');
  const [inviteRoleId, setInviteRoleId] = useState('');
  const [isInviting, setIsInviting] = useState(false);

  const load = async () => {
    if (!sessionToken || !canView) {
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    setError(null);
    try {
      const [teamData, roleData] = await Promise.all([listTeam(sessionToken), listAdminRoles(sessionToken)]);
      setTeam(teamData);
      setRoles(roleData);
      if (!roleData.some((role) => role.id === inviteRoleId)) setInviteRoleId(roleData[0]?.id ?? '');
    } catch (err: any) {
      setError(formatTeamError(err, 'Failed to load team'));
    }
    setIsLoading(false);
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionToken, canView]);

  const handleInvite = async () => {
    if (!sessionToken || !canView || !canInvite || !inviteRoleId || isInviting) return;
    const telegramId = inviteTelegramId.trim();
    if (!/^[1-9]\d*$/.test(telegramId)) {
      setError('A real, positive Telegram numeric ID is required. Usernames are not supported.');
      return;
    }
    setIsInviting(true);
    setError(null);
    try {
      await inviteByTelegram(sessionToken, { telegramId, name: inviteName, roleId: inviteRoleId });
      setInviteName('');
      setInviteTelegramId('');
      await load();
    } catch (err: any) {
      setError(formatTeamError(err, 'Failed to invite team member'));
    }
    setIsInviting(false);
  };

  const handleRoleChange = async (member: AdminTeamMember, roleId: string) => {
    if (!sessionToken || !canView || !canAssignRoles || busyId || isSelf(member, currentAdminUserId)) return;
    setBusyId(member.adminUserId);
    setError(null);
    try {
      await updateTeamMemberRole(sessionToken, member.adminUserId, roleId);
      await load();
    } catch (err: any) {
      setError(formatTeamError(err, 'Failed to update role'));
    }
    setBusyId(null);
  };

  const handleToggleActive = async (member: AdminTeamMember) => {
    if (!sessionToken || !canView || !canSetActive || busyId || isSelf(member, currentAdminUserId)) return;
    setBusyId(member.adminUserId);
    setError(null);
    try {
      await setTeamMemberActive(sessionToken, member.adminUserId, !member.isActive);
      await load();
    } catch (err: any) {
      setError(formatTeamError(err, 'Failed to update status'));
    }
    setBusyId(null);
  };

  if (!canView) {
    return <p role="status" className="text-sm text-mist">Team Management → View is required to access the team.</p>;
  }

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-lg font-semibold text-white">👥 Team Management</h3>
        <p className="text-sm text-mist">
          Invite teammates by their real Telegram numeric ID. Administrators sign in through
          Telegram only; email/password login is retired. Assign a role to control what they can see and edit.
        </p>
      </div>

      {error && (
        <div className="rounded-lg border border-red-700 bg-red-950/40 p-3 text-sm text-red-300">{error}</div>
      )}

      {/* Invite form */}
      {canInvite && <Card variant="default" padding="md">
        <CardContent className="space-y-3">
          <h4 className="font-medium text-paper">➕ Invite Teammate</h4>
          <Input label="Display name (optional)" value={inviteName} onChange={(e) => setInviteName(e.target.value)} />
          <Input label="Telegram numeric ID" inputMode="numeric" value={inviteTelegramId} onChange={(e) => setInviteTelegramId(e.target.value)} />

          <Select
            label="Role"
            options={roles.map((r) => ({ value: r.id, label: r.name }))}
            value={inviteRoleId}
            onChange={(e) => setInviteRoleId(e.target.value)}
            disabled={isLoading || isInviting || roles.length === 0}
          />
          {!isLoading && roles.length === 0 && (
            <p className="text-xs text-mist" role="status">No assignable roles are available for this administrator.</p>
          )}
          <Button variant="primary" fullWidth isLoading={isInviting} disabled={isLoading || !inviteRoleId} onClick={handleInvite}>
            Invite
          </Button>
        </CardContent>
      </Card>}

      {/* Team list */}
      {isLoading ? (
        <p className="text-sm text-mist">Loading team…</p>
      ) : (
        <div className="space-y-2">
          {team.map((member) => (
            <Card key={member.adminUserId} variant="default" padding="md">
              <CardContent className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="font-medium text-paper">
                    {member.firstName ?? member.email ?? member.telegramUsername ?? 'Team member'}
                    {isSelf(member, currentAdminUserId) && (
                      <span className="ml-2 text-xs text-mist">(you)</span>
                    )}
                  </p>
                  <p className="text-xs text-mist">
                    {member.email ?? `Telegram: ${member.telegramUsername ?? member.telegramId}`}
                    {member.lastLoginAt && ` · last login ${new Date(member.lastLoginAt).toLocaleString()}`}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {canAssignRoles && !isSelf(member, currentAdminUserId) ? <Select
                    aria-label={`Role for ${member.firstName ?? member.telegramUsername ?? 'team member'}`}
                    options={[
                      ...(!roles.some((role) => role.id === member.roleId) ? [{ value: member.roleId, label: member.roleName }] : []),
                      ...roles.map((r) => ({ value: r.id, label: r.name })),
                    ]}
                    value={member.roleId}
                    disabled={busyId !== null || roles.length === 0}
                    onChange={(e) => handleRoleChange(member, e.target.value)}
                  /> : <span className="text-xs text-mist">{member.roleName}</span>}
                  <Badge variant={member.isActive ? 'success' : 'danger'} size="sm">
                    {member.isActive ? 'Active' : 'Deactivated'}
                  </Badge>
                  {canSetActive && <Button
                    variant={member.isActive ? 'danger' : 'secondary'}
                    size="sm"
                    isLoading={busyId === member.adminUserId}
                    disabled={busyId !== null || isSelf(member, currentAdminUserId)}
                    onClick={() => handleToggleActive(member)}
                  >
                    {member.isActive ? 'Deactivate' : 'Reactivate'}
                  </Button>}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
