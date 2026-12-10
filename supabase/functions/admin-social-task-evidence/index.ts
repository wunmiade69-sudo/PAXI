// Administrator-only review queue for private manual task evidence. This
// endpoint is deliberately separate from generic task configuration and cannot
// grant a reward itself; the database procedure performs the guarded progress
// completion only after an authorized, independent approval.
import { createSupabaseAdminClient } from '../_shared/supabaseAdmin.ts';
import { corsHeaders } from '../_shared/cors.ts';
import { validateAdminSession } from '../_shared/adminSession.ts';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const BUCKET = 'paxi-task-evidence';

function response(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });
  if (req.method !== 'POST') return response({ error: 'Method not allowed', code: 'method_not_allowed' }, 405);

  let body: Record<string, unknown>;
  try { body = await req.json() as Record<string, unknown>; } catch { return response({ error: 'Invalid request body', code: 'invalid_body' }, 400); }
  const sessionToken = typeof body.sessionToken === 'string' ? body.sessionToken : '';
  const mode = body.mode;
  if (!sessionToken || (mode !== 'list' && mode !== 'review')) return response({ error: 'A valid administrator session and action are required.', code: 'invalid_request' }, 400);

  const supabaseAdmin = createSupabaseAdminClient();
  const { data: session } = await validateAdminSession(supabaseAdmin, sessionToken);
  if (!session) return response({ error: 'Invalid or expired administrator session.', code: 'invalid_session' }, 401);
  const permissions = session.admin_users.admin_roles.permissions.tasks ?? {};
  if (mode === 'list' && permissions.view !== true) return response({ error: 'Permission denied.', code: 'permission_denied' }, 403);
  if (mode === 'review' && permissions.edit !== true) return response({ error: 'Permission denied.', code: 'permission_denied' }, 403);

  if (mode === 'list') {
    const { data, error } = await supabaseAdmin
      .from('social_task_evidence')
      .select('id, task_id, user_id, storage_path, mime_type, byte_size, status, submitted_at, review_note, reviewed_at, task:tasks(id, title, code, social_target:manual_social_task_targets(provider, target_identifier, target_label, target_url))')
      .eq('status', 'pending')
      .order('submitted_at', { ascending: true })
      .limit(100);
    if (error) return response({ error: 'Evidence queue could not be loaded.', code: 'queue_load_failed' }, 500);
    const evidence = await Promise.all((data ?? []).map(async (row) => {
      const { data: signed } = await supabaseAdmin.storage.from(BUCKET).createSignedUrl(row.storage_path, 300);
      return { ...row, previewUrl: signed?.signedUrl ?? null };
    }));
    return response({ evidence });
  }

  const evidenceId = typeof body.evidenceId === 'string' ? body.evidenceId : '';
  const action = body.action;
  const reviewNote = typeof body.reviewNote === 'string' ? body.reviewNote.trim() : '';
  if (!UUID_PATTERN.test(evidenceId) || (action !== 'approved' && action !== 'rejected') || reviewNote.length > 280) {
    return response({ error: 'Evidence ID, review action, or review note is invalid.', code: 'invalid_review' }, 400);
  }
  const reviewerUserId = (session.admin_users as { user_id?: string | null } | null)?.user_id;
  if (!reviewerUserId) return response({ error: 'Administrator account is not linked to a player identity.', code: 'admin_identity_invalid' }, 403);
  const { data: reviewed, error: reviewError } = await supabaseAdmin.rpc('admin_review_manual_social_evidence', {
    p_reviewer_user_id: reviewerUserId,
    p_evidence_id: evidenceId,
    p_action: action,
    p_review_note: reviewNote || null,
  });
  if (reviewError || !reviewed) return response({ error: reviewError?.message ?? 'Evidence review could not be recorded.', code: 'review_failed' }, 400);
  await supabaseAdmin.from('audit_logs').insert({
    actor_type: 'admin',
    actor_id: session.admin_user_id,
    action: `social_task_evidence.${action}`,
    entity_type: 'social_task_evidence',
    entity_id: evidenceId,
    after_data: { status: action, review_note_present: Boolean(reviewNote) },
    ip_address: req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? null,
    user_agent: req.headers.get('user-agent') ?? null,
  });
  return response({ evidence: reviewed });
});
