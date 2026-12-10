// Players may upload evidence for an enabled manual-review task, but this endpoint never
// changes task progress. It issues a short-lived private upload token, verifies
// the uploaded image server-side, and then leaves it pending for admin review.
import { createSupabaseAdminClient } from '../_shared/supabaseAdmin.ts';
import { getAuthenticatedUser } from '../_shared/getAuthenticatedUser.ts';
import { corsHeaders } from '../_shared/cors.ts';

const BUCKET = 'paxi-task-evidence';
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SHA256_PATTERN = /^[a-f0-9]{64}$/;
const MIME_EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

function response(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
}

function supportedImage(bytes: Uint8Array, mimeType: string): boolean {
  if (mimeType === 'image/png') return bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 && bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a;
  if (mimeType === 'image/jpeg') return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (mimeType === 'image/webp') return bytes.length >= 12 && bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50;
  return false;
}

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return Array.from(digest).map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });
  if (req.method !== 'POST') return response({ error: 'Method not allowed', code: 'method_not_allowed' }, 405);

  const user = await getAuthenticatedUser(req);
  if (!user) return response({ error: 'Authenticate with Telegram before submitting task evidence.', code: 'unauthorized' }, 401);

  let body: Record<string, unknown>;
  try { body = await req.json() as Record<string, unknown>; } catch { return response({ error: 'Invalid request body', code: 'invalid_body' }, 400); }
  const mode = body.mode;
  const taskId = typeof body.taskId === 'string' ? body.taskId : '';
  if ((mode !== 'create_upload' && mode !== 'finalize_upload') || !UUID_PATTERN.test(taskId)) {
    return response({ error: 'A valid task ID and upload action are required.', code: 'invalid_request' }, 400);
  }

  const supabaseAdmin = createSupabaseAdminClient();

  if (mode === 'create_upload') {
    const mimeType = typeof body.mimeType === 'string' ? body.mimeType.toLowerCase() : '';
    const byteSize = typeof body.byteSize === 'number' ? body.byteSize : Number(body.byteSize);
    const sha256 = typeof body.sha256 === 'string' ? body.sha256.toLowerCase() : '';
    if (!MIME_EXTENSIONS[mimeType] || !Number.isSafeInteger(byteSize) || byteSize <= 0 || byteSize > 5_242_880 || !SHA256_PATTERN.test(sha256)) {
      return response({ error: 'Use a JPEG, PNG, or WebP screenshot no larger than 5 MB.', code: 'invalid_file_metadata' }, 400);
    }

    const { data: task, error: taskError } = await supabaseAdmin
      .from('tasks')
      .select('id, is_active, frequency, requirement_type, social_target:manual_social_task_targets(provider, target_label, target_url)')
      .eq('id', taskId)
      .single();
    const target = Array.isArray(task?.social_target) ? task.social_target[0] : task?.social_target;
    if (taskError || !task || !task.is_active || task.frequency !== 'one_time' || task.requirement_type !== 'manual_social_evidence' || !target) {
      return response({ error: 'This manual social task is unavailable.', code: 'task_unavailable' }, 404);
    }

    const { data: existing, error: existingError } = await supabaseAdmin
      .from('social_task_evidence')
      .select('id, status, storage_path')
      .eq('task_id', taskId)
      .eq('user_id', user.id)
      .in('status', ['uploading', 'pending', 'approved'])
      .maybeSingle();
    if (existingError) return response({ error: 'Evidence status could not be checked.', code: 'evidence_lookup_failed' }, 500);
    if (existing?.status === 'pending') return response({ error: 'Your evidence is already awaiting administrator review.', code: 'evidence_pending' }, 409);
    if (existing?.status === 'approved') return response({ error: 'This task evidence has already been approved.', code: 'evidence_approved' }, 409);
    if (existing?.status === 'uploading') {
      await supabaseAdmin.storage.from(BUCKET).remove([existing.storage_path]);
      const { error: staleError } = await supabaseAdmin.from('social_task_evidence').delete().eq('id', existing.id).eq('user_id', user.id).eq('status', 'uploading');
      if (staleError) return response({ error: 'A previous upload is still being prepared. Please try again.', code: 'stale_upload_cleanup_failed' }, 409);
    }

    const evidenceId = crypto.randomUUID();
    const path = `${user.id}/${taskId}/${evidenceId}.${MIME_EXTENSIONS[mimeType]}`;
    const { error: insertError } = await supabaseAdmin.from('social_task_evidence').insert({
      id: evidenceId,
      task_id: taskId,
      user_id: user.id,
      storage_path: path,
      mime_type: mimeType,
      byte_size: byteSize,
      sha256,
      status: 'uploading',
    });
    if (insertError) {
      if (insertError.code === '23505') return response({ error: 'This exact screenshot was already submitted for this task.', code: 'duplicate_evidence' }, 409);
      return response({ error: 'Evidence submission could not be prepared.', code: 'evidence_create_failed' }, 500);
    }

    const { data: upload, error: uploadError } = await supabaseAdmin.storage.from(BUCKET).createSignedUploadUrl(path, { upsert: false });
    if (uploadError || !upload?.token) {
      await supabaseAdmin.from('social_task_evidence').delete().eq('id', evidenceId).eq('status', 'uploading');
      return response({ error: 'Private screenshot upload could not be prepared.', code: 'upload_token_failed' }, 500);
    }
    return response({ evidenceId, path, token: upload.token });
  }

  const evidenceId = typeof body.evidenceId === 'string' ? body.evidenceId : '';
  if (!UUID_PATTERN.test(evidenceId)) return response({ error: 'A valid evidence ID is required.', code: 'invalid_evidence_id' }, 400);

  const { data: evidence, error: evidenceError } = await supabaseAdmin
    .from('social_task_evidence')
    .select('id, task_id, storage_path, mime_type, byte_size, sha256, status')
    .eq('id', evidenceId)
    .eq('task_id', taskId)
    .eq('user_id', user.id)
    .eq('status', 'uploading')
    .maybeSingle();
  if (evidenceError || !evidence) return response({ error: 'The pending upload was not found.', code: 'upload_not_found' }, 404);

  const { data: task, error: activeTaskError } = await supabaseAdmin
    .from('tasks')
    .select('id, is_active, frequency, requirement_type, social_target:manual_social_task_targets(task_id)')
    .eq('id', taskId)
    .single();
  const activeTarget = Array.isArray(task?.social_target) ? task.social_target[0] : task?.social_target;
  if (activeTaskError || !task || !task.is_active || task.frequency !== 'one_time' || task.requirement_type !== 'manual_social_evidence' || !activeTarget) {
    return response({ error: 'This manual social task is no longer available.', code: 'task_unavailable' }, 409);
  }

  const { data: file, error: downloadError } = await supabaseAdmin.storage.from(BUCKET).download(evidence.storage_path);
  if (downloadError || !file) return response({ error: 'Upload was not received. Please choose the screenshot again.', code: 'upload_missing' }, 409);
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes.byteLength !== evidence.byte_size || !supportedImage(bytes, evidence.mime_type) || await sha256Hex(bytes) !== evidence.sha256) {
    await supabaseAdmin.storage.from(BUCKET).remove([evidence.storage_path]);
    await supabaseAdmin.from('social_task_evidence').delete().eq('id', evidence.id).eq('user_id', user.id).eq('status', 'uploading');
    return response({ error: 'The uploaded file did not match the approved screenshot format. Please submit a new image.', code: 'upload_validation_failed' }, 400);
  }

  const { data: finalized, error: finalizeError } = await supabaseAdmin
    .from('social_task_evidence')
    .update({ status: 'pending' })
    .eq('id', evidence.id)
    .eq('user_id', user.id)
    .eq('status', 'uploading')
    .select('id, task_id, status, submitted_at')
    .single();
  if (finalizeError || !finalized) return response({ error: 'Evidence could not be queued for review.', code: 'evidence_finalize_failed' }, 500);
  return response({ evidence: finalized, message: 'Screenshot submitted for administrator review. No reward has been released.' });
});

