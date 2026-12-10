import { FunctionsHttpError } from "@supabase/supabase-js";
import { supabase } from "@lib/supabase/supabaseClient";
import { getPaxiLocale, type PaxiLocale } from "@lib/telegram/telegramClient";
import type {
  SocialTaskEvidence,
  ManualTaskProvider,
  Task,
  TaskFrequency,
  TaskWithProgress,
  UserTaskProgress,
} from "../types/task.types";

interface TaskRow {
  id: string;
  code: string;
  title: string;
  description: string | null;
  frequency: TaskFrequency;
  requirement_type: string;
  requirement_value: string;
  reward_config_id: string;
  sort_order: number;
  reward_config: { label: string } | null;
  telegram_target?:
    | { chat_id: string; chat_label: string; join_url: string }
    | Array<{ chat_id: string; chat_label: string; join_url: string }>
    | null;
  manual_social_target?:
    | {
        provider: ManualTaskProvider;
        target_identifier: string;
        target_label: string;
        target_url: string;
        instructions: string | null;
      }
    | Array<{
        provider: ManualTaskProvider;
        target_identifier: string;
        target_label: string;
        target_url: string;
        instructions: string | null;
      }>
    | null;
}

function firstRelation<T>(relation: T | T[] | null | undefined): T | null {
  if (Array.isArray(relation)) return relation[0] ?? null;
  return relation ?? null;
}

function mapTaskRow(row: TaskRow): Task {
  const telegramTarget = firstRelation(row.telegram_target);
  const manualSocialTarget = firstRelation(row.manual_social_target);
  return {
    id: row.id,
    code: row.code,
    title: row.title,
    description: row.description,
    frequency: row.frequency,
    requirementType: row.requirement_type,
    requirementValue: row.requirement_value,
    rewardConfigId: row.reward_config_id,
    rewardLabel: row.reward_config?.label ?? "Reward",
    sortOrder: row.sort_order,
    telegramTarget: telegramTarget
      ? {
          chatId: telegramTarget.chat_id,
          chatLabel: telegramTarget.chat_label,
          joinUrl: telegramTarget.join_url,
        }
      : null,
    manualSocialTarget: manualSocialTarget
      ? {
          provider: manualSocialTarget.provider,
          targetIdentifier: manualSocialTarget.target_identifier,
          targetLabel: manualSocialTarget.target_label,
          targetUrl: manualSocialTarget.target_url,
          instructions: manualSocialTarget.instructions,
        }
      : null,
  };
}

interface ProgressRow {
  id: string;
  user_id: string;
  task_id: string;
  period_start: string;
  period_end: string;
  progress: string;
  completed_at: string | null;
  claimed_at: string | null;
}

interface SocialEvidenceRow {
  id: string;
  user_id?: string;
  task_id: string;
  status: "uploading" | "pending" | "approved" | "rejected";
  submitted_at: string;
  review_note: string | null;
}

function mapProgressRow(row: ProgressRow): UserTaskProgress {
  return {
    id: row.id,
    userId: row.user_id,
    taskId: row.task_id,
    periodStart: row.period_start,
    periodEnd: row.period_end,
    progress: row.progress,
    completedAt: row.completed_at,
    claimedAt: row.claimed_at,
  };
}

function mapSocialEvidenceRow(row: SocialEvidenceRow): SocialTaskEvidence {
  return {
    id: row.id,
    taskId: row.task_id,
    status: row.status,
    submittedAt: row.submitted_at,
    reviewNote: row.review_note,
  };
}

/**
 * Display-only mirror of resolve_task_period()'s daily/weekly branches.
 * The server always re-resolves the real period before task mutations.
 */
function currentPeriodStart(frequency: TaskFrequency): string | null {
  const now = new Date();
  if (frequency === "daily") return now.toISOString().slice(0, 10);
  if (frequency === "weekly") {
    const day = now.getUTCDay();
    const monday = new Date(
      Date.UTC(
        now.getUTCFullYear(),
        now.getUTCMonth(),
        now.getUTCDate() - ((day + 6) % 7)
      )
    );
    return monday.toISOString().slice(0, 10);
  }
  return null;
}

/** Active tasks merged only with the caller's RLS-scoped progress and evidence rows. */
export async function getTasksByFrequency(
  frequency: TaskFrequency,
  ownerId?: string
): Promise<TaskWithProgress[]> {
  const { data: taskRows, error: taskError } = await supabase
    .from("tasks")
    .select(
      "id, code, title, description, frequency, requirement_type, requirement_value::text, reward_config_id, sort_order, reward_config:reward_config_id(label), telegram_target:telegram_task_targets(chat_id, chat_label, join_url), manual_social_target:manual_social_task_targets(provider, target_identifier, target_label, target_url, instructions)"
    )
    .eq("is_active", true)
    .eq("frequency", frequency)
    .order("sort_order", { ascending: true });
  if (taskError) throw new Error(taskError.message);

  const tasks = ((taskRows ?? []) as unknown as TaskRow[]).map(mapTaskRow);
  if (tasks.length === 0) return [];

  const periodStart = currentPeriodStart(frequency);
  let progressRows: ProgressRow[] = [];
  if (periodStart) {
    let query = supabase
      .from("user_task_progress")
      .select(
        "id, user_id, task_id, period_start, period_end, progress::text, completed_at, claimed_at"
      )
      .in(
        "task_id",
        tasks.map(task => task.id)
      )
      .eq("period_start", periodStart);
    if (ownerId) query = query.eq("user_id", ownerId);
    const { data, error } = await query;
    if (error) throw new Error(error.message);
    progressRows = (data ?? []) as ProgressRow[];
  } else if (frequency === "one_time") {
    let query = supabase
      .from("user_task_progress")
      .select(
        "id, user_id, task_id, period_start, period_end, progress::text, completed_at, claimed_at"
      )
      .in(
        "task_id",
        tasks.map(task => task.id)
      );
    if (ownerId) query = query.eq("user_id", ownerId);
    const { data, error } = await query;
    if (error) throw new Error(error.message);
    progressRows = (data ?? []) as ProgressRow[];
  }
  const progressByTaskId = new Map(
    progressRows.filter(row => !ownerId || row.user_id === ownerId)
      .map(row => [row.task_id, mapProgressRow(row)])
  );

  const manualTaskIds = tasks
    .filter(task => task.requirementType === "manual_social_evidence")
    .map(task => task.id);
  let evidenceByTaskId = new Map<string, SocialTaskEvidence>();
  if (manualTaskIds.length > 0) {
    let query = supabase
      .from("social_task_evidence")
      .select("id, user_id, task_id, status, submitted_at, review_note")
      .in("task_id", manualTaskIds)
      .order("submitted_at", { ascending: false })
      .order("id", { ascending: false });
    if (ownerId) query = query.eq("user_id", ownerId);
    const { data: evidenceRows, error: evidenceError } = await query;
    if (evidenceError) throw new Error(evidenceError.message);
    // Rows are newest first. Do not let an older attempt overwrite a resubmission.
    for (const row of (evidenceRows ?? []) as SocialEvidenceRow[]) {
      if (ownerId && row.user_id !== ownerId) continue;
      if (!evidenceByTaskId.has(row.task_id)) evidenceByTaskId.set(row.task_id, mapSocialEvidenceRow(row));
    }
  }

  return tasks.map(task => ({
    ...task,
    progress: progressByTaskId.get(task.id) ?? null,
    socialEvidence: evidenceByTaskId.get(task.id) ?? null,
  }));
}

interface TaskActionErrorBody {
  error: string;
  code: string;
}

const telegramVerificationMessages: Record<
  PaxiLocale,
  Record<string, string>
> = {
  en: {
    not_a_member:
      "Join Paxi official in Telegram, then return here and tap Verify.",
    bot_not_administrator:
      "Telegram verification is temporarily unavailable. Please try again later.",
    membership_check_failed:
      "We could not confirm your membership yet. Make sure you joined Paxi official, wait a moment, then try Verify again.",
    telegram_unavailable:
      "Telegram is temporarily unavailable. Please wait a moment and try again.",
    telegram_not_configured:
      "Telegram verification is temporarily unavailable. Please try again later.",
    telegram_bot_invalid:
      "Telegram verification is temporarily unavailable. Please try again later.",
    telegram_identity_unavailable:
      "Your Telegram account is not ready for verification yet. Reopen PAXI from Telegram and try again.",
    task_unavailable:
      "This community task is currently unavailable. Refresh Tasks and try again.",
    invalid_task_id:
      "This task needs to refresh. Go back to Tasks and try again.",
    invalid_body: "This task needs to refresh. Go back to Tasks and try again.",
    unauthorized:
      "Open PAXI from Telegram and sign in before verifying this task.",
    not_authenticated:
      "Open PAXI from Telegram and sign in before verifying this task.",
    UNAUTHORIZED_NO_AUTH_HEADER:
      "Open PAXI from Telegram and sign in before verifying this task.",
    completion_failed:
      "Your membership was confirmed, but we could not save the task yet. Try Verify again; no reward was claimed.",
    unknown:
      "We could not verify your Telegram membership. Please try again in a moment.",
  },
  es: {
    not_a_member:
      "Únete a Paxi official en Telegram y vuelve aquí para tocar Verificar.",
    bot_not_administrator:
      "La verificación de Telegram no está disponible temporalmente. Inténtalo de nuevo más tarde.",
    membership_check_failed:
      "Aún no pudimos confirmar tu membresía. Asegúrate de haberte unido a Paxi official, espera un momento e inténtalo de nuevo.",
    telegram_unavailable:
      "Telegram no está disponible temporalmente. Espera un momento e inténtalo de nuevo.",
    telegram_not_configured:
      "La verificación de Telegram no está disponible temporalmente. Inténtalo de nuevo más tarde.",
    telegram_bot_invalid:
      "La verificación de Telegram no está disponible temporalmente. Inténtalo de nuevo más tarde.",
    telegram_identity_unavailable:
      "Tu cuenta de Telegram aún no está lista para verificarse. Vuelve a abrir PAXI desde Telegram e inténtalo de nuevo.",
    task_unavailable:
      "Esta tarea comunitaria no está disponible ahora. Actualiza Tareas e inténtalo de nuevo.",
    invalid_task_id:
      "Esta tarea necesita actualizarse. Vuelve a Tareas e inténtalo de nuevo.",
    invalid_body:
      "Esta tarea necesita actualizarse. Vuelve a Tareas e inténtalo de nuevo.",
    unauthorized:
      "Abre PAXI desde Telegram e inicia sesión antes de verificar esta tarea.",
    not_authenticated:
      "Abre PAXI desde Telegram e inicia sesión antes de verificar esta tarea.",
    UNAUTHORIZED_NO_AUTH_HEADER:
      "Abre PAXI desde Telegram e inicia sesión antes de verificar esta tarea.",
    completion_failed:
      "Tu membresía fue confirmada, pero no pudimos guardar la tarea. Inténtalo de nuevo; no se reclamó ninguna recompensa.",
    unknown:
      "No pudimos verificar tu membresía de Telegram. Inténtalo de nuevo en un momento.",
  },
  fr: {
    not_a_member:
      "Rejoignez Paxi official sur Telegram, puis revenez ici et appuyez sur Vérifier.",
    bot_not_administrator:
      "La vérification Telegram est temporairement indisponible. Veuillez réessayer plus tard.",
    membership_check_failed:
      "Nous n’avons pas encore pu confirmer votre adhésion. Rejoignez Paxi official, attendez un instant, puis réessayez.",
    telegram_unavailable:
      "Telegram est temporairement indisponible. Attendez un instant, puis réessayez.",
    telegram_not_configured:
      "La vérification Telegram est temporairement indisponible. Veuillez réessayer plus tard.",
    telegram_bot_invalid:
      "La vérification Telegram est temporairement indisponible. Veuillez réessayer plus tard.",
    telegram_identity_unavailable:
      "Votre compte Telegram n’est pas encore prêt pour la vérification. Rouvrez PAXI depuis Telegram, puis réessayez.",
    task_unavailable:
      "Cette mission communautaire est momentanément indisponible. Actualisez les missions, puis réessayez.",
    invalid_task_id:
      "Cette mission doit être actualisée. Revenez aux missions, puis réessayez.",
    invalid_body:
      "Cette mission doit être actualisée. Revenez aux missions, puis réessayez.",
    unauthorized:
      "Ouvrez PAXI depuis Telegram et connectez-vous avant de vérifier cette mission.",
    not_authenticated:
      "Ouvrez PAXI depuis Telegram et connectez-vous avant de vérifier cette mission.",
    UNAUTHORIZED_NO_AUTH_HEADER:
      "Ouvrez PAXI depuis Telegram et connectez-vous avant de vérifier cette mission.",
    completion_failed:
      "Votre adhésion a été confirmée, mais la mission n’a pas pu être enregistrée. Réessayez ; aucune récompense n’a été réclamée.",
    unknown:
      "Nous n’avons pas pu vérifier votre adhésion Telegram. Veuillez réessayer dans un instant.",
  },
};

async function errorMessage(error: unknown, fallback: string): Promise<string> {
  if (error instanceof FunctionsHttpError) {
    try {
      return (
        ((await error.context.json()) as TaskActionErrorBody).error || fallback
      );
    } catch {
      return fallback;
    }
  }
  return error instanceof Error ? error.message : fallback;
}

/**
 * Server codes remain available in telemetry and function logs, but the task
 * surface presents a clear recovery action rather than a transport/code detail.
 */
async function telegramVerificationMessage(error: unknown): Promise<string> {
  const locale = getPaxiLocale();
  // Every locale defines the "unknown" recovery message.
  const fallback = telegramVerificationMessages[locale].unknown!;
  if (!(error instanceof FunctionsHttpError)) return fallback;

  try {
    const body = (await error.context.json()) as Partial<TaskActionErrorBody>;
    return body.code
      ? (telegramVerificationMessages[locale][body.code] ?? fallback)
      : fallback;
  } catch {
    return fallback;
  }
}

export type TaskEngagementEvent = "viewed" | "started";
export type TaskEngagementSource = "task_card" | "task_link" | "task_verify" | "task_action";

/** Records funnel analytics only; the endpoint cannot advance progress or issue rewards. */
export async function trackTaskEngagement(
  taskId: string,
  eventType: TaskEngagementEvent,
  source: TaskEngagementSource
): Promise<void> {
  const { error } = await supabase.functions.invoke("track-task-engagement", {
    body: { taskId, eventType, source, eventKey: crypto.randomUUID() },
  });
  if (error) throw new Error("Task engagement could not be recorded.");
}

/** Claims a completed task's reward for its canonical current period. */
export async function claimTaskReward(
  taskId: string
): Promise<UserTaskProgress> {
  const { data, error } = await supabase.functions.invoke<{
    progress: ProgressRow;
  }>("task-claim", { body: { taskId, idempotencyKey: crypto.randomUUID() } });
  if (error)
    throw new Error(
      await errorMessage(error, "Task reward could not be claimed.")
    );
  if (!data?.progress) throw new Error("Task claim returned no data.");
  return mapProgressRow(data.progress);
}

/** Requests a server-side Bot API membership check for one configured Telegram task. */
export async function verifyTelegramTask(
  taskId: string
): Promise<UserTaskProgress> {
  const { data, error } = await supabase.functions.invoke<{
    progress: ProgressRow;
  }>("verify-telegram-task", { body: { taskId } });
  if (error) throw new Error(await telegramVerificationMessage(error));
  if (!data?.progress)
    throw new Error("Telegram verification returned no task progress.");
  return mapProgressRow(data.progress);
}

async function fileSha256(file: File): Promise<string> {
  const digest = new Uint8Array(
    await crypto.subtle.digest("SHA-256", await file.arrayBuffer())
  );
  return Array.from(digest)
    .map(byte => byte.toString(16).padStart(2, "0"))
    .join("");
}

/** Uploads evidence privately. The server only queues it for review; it never completes a task. */
export async function submitSocialTaskEvidence(
  taskId: string,
  file: File
): Promise<SocialTaskEvidence> {
  const permitted = ["image/jpeg", "image/png", "image/webp"];
  if (!permitted.includes(file.type) || file.size <= 0 || file.size > 5_242_880)
    throw new Error(
      "Choose a JPEG, PNG, or WebP screenshot no larger than 5 MB."
    );
  const sha256 = await fileSha256(file);
  const { data: created, error: createError } =
    await supabase.functions.invoke<{
      evidenceId: string;
      path: string;
      token: string;
    }>("submit-social-task-evidence", {
      body: {
        mode: "create_upload",
        taskId,
        mimeType: file.type,
        byteSize: file.size,
        sha256,
      },
    });
  if (createError || !created?.evidenceId || !created.path || !created.token)
    throw new Error(
      await errorMessage(
        createError,
        "Private screenshot upload could not be prepared."
      )
    );

  const { error: uploadError } = await supabase.storage
    .from("paxi-task-evidence")
    .uploadToSignedUrl(created.path, created.token, file, {
      contentType: file.type,
    });
  if (uploadError)
    throw new Error("Screenshot upload failed. Please try again.");

  const { data: finalized, error: finalizeError } =
    await supabase.functions.invoke<{ evidence: SocialEvidenceRow }>(
      "submit-social-task-evidence",
      {
        body: {
          mode: "finalize_upload",
          taskId,
          evidenceId: created.evidenceId,
        },
      }
    );
  if (finalizeError || !finalized?.evidence)
    throw new Error(
      await errorMessage(
        finalizeError,
        "Screenshot could not be queued for review."
      )
    );
  return mapSocialEvidenceRow(finalized.evidence);
}
