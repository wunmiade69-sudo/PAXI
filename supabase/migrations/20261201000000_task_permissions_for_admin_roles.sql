-- PAXI: task management has a dedicated RBAC scope because tasks can spend
-- funded reward pools. Existing Super Admins must receive the scope or the
-- server-authoritative admin-tasks function correctly returns permission_denied.
-- This migration is additive and does not weaken authentication or RLS.

update public.admin_roles
set permissions = permissions
  || jsonb_build_object('tasks', jsonb_build_object('view', true, 'edit', true))
where name = 'Super Admin';

-- Read-only visibility for general and treasury administrators. A team member
-- must be explicitly assigned tasks.edit before they can create or change a
-- reward-bearing task.
update public.admin_roles
set permissions = permissions
  || jsonb_build_object('tasks', jsonb_build_object('view', true, 'edit', false))
where name in ('Admin', 'Treasury Manager');

-- Keep the seed definition aligned for fresh environments.
