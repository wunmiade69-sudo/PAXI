// PAXI - POST /functions/v1/admin-tasks
// Administrator task catalogue only. Progress and reward grants stay in the
// existing server-owned task engine and can never be advanced from this route.
import { createSupabaseAdminClient } from "../_shared/supabaseAdmin.ts";
import { corsHeaders } from "../_shared/cors.ts";
import { validateAdminSession } from "../_shared/adminSession.ts";
import { isExternalTaskProvider, normalizeManualTaskTarget } from "../_shared/manualTaskTarget.ts";

const SUPPORTED_REQUIREMENTS = new Set([
  "daily_checkin",
  "mining_claim",
  "telegram_membership",
  "manual_social_evidence",
]);
const CODE_PATTERN = /^[a-z][a-z0-9_]{2,63}$/;
const TELEGRAM_CHAT_ID_PATTERN = /^-\d{5,20}$/;

type TelegramBotIdentity = { ok?: boolean; result?: { id?: number } };
type TelegramChatMember = { ok?: boolean; result?: { status?: string } };

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function nonEmptyText(value: unknown, maxLength: number): string | null {
  if (typeof value !== "string") return null;
  const normalized = value.trim();
  return normalized.length > 0 && normalized.length <= maxLength
    ? normalized
    : null;
}

function validTelegramJoinUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value.trim());
    const hostname = url.hostname.toLowerCase();
    const isTelegramHost =
      hostname === "t.me" ||
      hostname === "telegram.me" ||
      hostname.endsWith(".t.me") ||
      hostname.endsWith(".telegram.me");
    return url.protocol === "https:" &&
      isTelegramHost &&
      url.username === "" &&
      url.password === "" &&
      url.pathname.length > 1
      ? url.toString()
      : null;
  } catch {
    return null;
  }
}

async function assertTelegramBotCanVerify(chatId: string): Promise<void> {
  const botToken = Deno.env.get("TELEGRAM_BOT_TOKEN");
  if (!botToken)
    throw new Error("Telegram verification is not configured yet.");
  const getMe = await fetch(`https://api.telegram.org/bot${botToken}/getMe`, {
    signal: AbortSignal.timeout(8_000),
  });
  const bot = (await getMe.json().catch(() => ({}))) as TelegramBotIdentity;
  const botId = Number(bot.result?.id);
  if (!getMe.ok || !bot.ok || !Number.isSafeInteger(botId) || botId <= 0)
    throw new Error("The PAXI bot identity could not be verified.");
  const membershipResponse = await fetch(
    `https://api.telegram.org/bot${botToken}/getChatMember`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, user_id: botId }),
      signal: AbortSignal.timeout(8_000),
    }
  );
  const membership = (await membershipResponse
    .json()
    .catch(() => ({}))) as TelegramChatMember;
  if (
    !membershipResponse.ok ||
    !membership.ok ||
    !["creator", "administrator"].includes(membership.result?.status ?? "")
  ) {
    throw new Error(
      "Add the PAXI bot as an administrator in this group or channel before activating the task."
    );
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS")
    return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST")
    return jsonResponse(
      { error: "Method not allowed", code: "method_not_allowed" },
      405
    );

  const supabaseAdmin = createSupabaseAdminClient();
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return jsonResponse(
      { error: "Invalid request body", code: "invalid_body" },
      400
    );
  }

  const sessionToken =
    typeof body.sessionToken === "string" ? body.sessionToken : "";
  const mode = typeof body.mode === "string" ? body.mode : "";
  if (!sessionToken || !mode) {
    return jsonResponse(
      { error: "sessionToken and mode are required", code: "missing_fields" },
      400
    );
  }

  const { data: adminSession, error: sessionError } = await validateAdminSession(supabaseAdmin, sessionToken);

  if (sessionError || !adminSession) {
    return jsonResponse(
      { error: "Invalid or expired admin session", code: "invalid_session" },
      401
    );
  }

  const permissions =
    adminSession.admin_users?.admin_roles?.permissions?.tasks ?? {};
  const canView = permissions.view === true;
  const canEdit = permissions.edit === true;
  // Owner enables only after the constraint change and authenticated review/
  // claim acceptance pass. Old frontend/backend combinations default to off.
  const externalTaskReviewEnabled = Deno.env.get("PAXI_EXTERNAL_TASK_REVIEW_ENABLED") === "true";
  const auditLog = async (
    action: string,
    entityId: string | null,
    afterData: unknown
  ) => {
    await supabaseAdmin.from("audit_logs").insert({
      actor_type: "admin",
      actor_id: adminSession.admin_user_id,
      action,
      entity_type: "tasks",
      entity_id: entityId,
      after_data: afterData,
      ip_address:
        req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null,
      user_agent: req.headers.get("user-agent") ?? null,
    });
  };

  if (mode === "analytics") {
    if (!canView)
      return jsonResponse(
        { error: "Permission denied", code: "permission_denied" },
        403
      );
    const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
    const until = new Date().toISOString();
    const { data, error } = await supabaseAdmin.rpc(
      "admin_task_engagement_summary",
      { p_since: since, p_until: until }
    );
    if (error)
      return jsonResponse(
        { error: "Task analytics are not available yet. Apply the task engagement migration first.", code: "analytics_unavailable" },
        503
      );
    return jsonResponse({ analytics: data ?? [], periodDays: 30 });
  }

  // The admin catalogue deliberately includes inactive rows. Deactivation is
  // a reversible lifecycle change, not a delete: it hides the task from
  // players while preserving progress, claims, and audit history for review.
  if (mode === "list") {
    if (!canView)
      return jsonResponse(
        { error: "Permission denied", code: "permission_denied" },
        403
      );
    const [tasksResult, rewardsResult, poolsResult, seasonsResult] =
      await Promise.all([
        supabaseAdmin
          .from("tasks")
          .select(
            "id, code, title, description, frequency, requirement_type, requirement_value, reward_config_id, reward_pool_id, season_id, is_active, sort_order, created_at, updated_at, reward_config:reward_config_id(id, code, label, type, currency_type, amount, xp_amount), reward_pool:reward_pool_id(id, name, category, currency, season_id, is_active), season:season_id(id, name, is_active), telegram_target:telegram_task_targets(chat_id, chat_label, join_url), manual_social_target:manual_social_task_targets(provider, target_identifier, target_label, target_url, instructions)"
          )
          .in("frequency", ["daily", "weekly", "one_time"])
          .order("frequency")
          .order("sort_order"),
        supabaseAdmin
          .from("reward_config")
          .select(
            "id, code, label, type, currency_type, amount, item_id, item_quantity, xp_amount, is_active"
          )
          .eq("is_active", true)
          .order("label"),
        supabaseAdmin
          .from("reward_pools")
          .select("id, name, category, currency, season_id, is_active")
          .eq("is_active", true)
          .order("name"),
        supabaseAdmin
          .from("seasons")
          .select("id, name, status, is_active, starts_at, ends_at")
          .eq("is_active", true)
          .order("starts_at", { ascending: false }),
      ]);
    const resultError =
      tasksResult.error ||
      rewardsResult.error ||
      poolsResult.error ||
      seasonsResult.error;
    if (resultError)
      return jsonResponse(
        { error: resultError.message, code: "catalogue_load_failed" },
        400
      );
    return jsonResponse({
      tasks: tasksResult.data ?? [],
      rewards: rewardsResult.data ?? [],
      pools: poolsResult.data ?? [],
      seasons: seasonsResult.data ?? [],
      manualEvidenceProviders: externalTaskReviewEnabled ? ["x", "reddit", "telegram_bot", "website", "linkedin", "facebook", "tiktok", "youtube"] : ["x", "reddit"],
    });
  }

  if (mode === "upsert") {
    if (!canEdit)
      return jsonResponse(
        { error: "Permission denied", code: "permission_denied" },
        403
      );
    const task = body.task as Record<string, unknown> | undefined;
    if (!task)
      return jsonResponse(
        { error: "task is required", code: "missing_fields" },
        400
      );

    const id = typeof task.id === "string" && task.id ? task.id : null;
    const code =
      typeof task.code === "string" ? task.code.trim().toLowerCase() : "";
    const title = nonEmptyText(task.title, 90);
    const description =
      typeof task.description === "string"
        ? task.description.trim().slice(0, 280)
        : null;
    const frequency = task.frequency;
    const requirementType = task.requirementType;
    const requirementValue = Number(task.requirementValue);
    const rewardConfigId =
      typeof task.rewardConfigId === "string" ? task.rewardConfigId : "";
    const rewardPoolId =
      typeof task.rewardPoolId === "string" && task.rewardPoolId
        ? task.rewardPoolId
        : null;
    const seasonId =
      typeof task.seasonId === "string" && task.seasonId ? task.seasonId : null;
    const telegramTarget = task.telegramTarget as
      | Record<string, unknown>
      | undefined;
    const manualSocialTarget = task.manualSocialTarget as
      | Record<string, unknown>
      | undefined;
    const sortOrder = Number.isInteger(Number(task.sortOrder))
      ? Number(task.sortOrder)
      : 0;
    const isActive = typeof task.isActive === "boolean" ? task.isActive : true;

    if (!CODE_PATTERN.test(code))
      return jsonResponse(
        {
          error:
            "Code must be 3–64 lowercase letters, numbers, or underscores and start with a letter.",
          code: "invalid_code",
        },
        400
      );
    if (!title)
      return jsonResponse(
        {
          error: "Title is required and must be at most 90 characters.",
          code: "invalid_title",
        },
        400
      );
    if (
      frequency !== "daily" &&
      frequency !== "weekly" &&
      frequency !== "one_time"
    )
      return jsonResponse(
        {
          error: "Only daily, weekly, and one-time tasks are supported here.",
          code: "invalid_frequency",
        },
        400
      );
    if (
      typeof requirementType !== "string" ||
      !SUPPORTED_REQUIREMENTS.has(requirementType)
    )
      return jsonResponse(
        {
          error:
            "Choose a requirement that is emitted by the server task engine.",
          code: "unsupported_requirement",
        },
        400
      );
    if (
      !Number.isFinite(requirementValue) ||
      requirementValue <= 0 ||
      requirementValue > 100000
    )
      return jsonResponse(
        {
          error:
            "Requirement value must be a positive number no greater than 100000.",
          code: "invalid_requirement_value",
        },
        400
      );
    if (
      (requirementType === "telegram_membership" ||
        requirementType === "manual_social_evidence") &&
      (frequency !== "one_time" || requirementValue !== 1)
    ) {
      return jsonResponse(
        {
          error:
            "Verified community tasks are one-time and must require exactly one completion.",
          code: "invalid_community_task",
        },
        400
      );
    }
    if (
      requirementType !== "telegram_membership" &&
      requirementType !== "manual_social_evidence" &&
      frequency === "one_time"
    ) {
      return jsonResponse(
        {
          error:
            "One-time tasks are reserved for verified community requirements.",
          code: "invalid_frequency",
        },
        400
      );
    }
    if (!rewardConfigId)
      return jsonResponse(
        {
          error: "An active reward configuration is required.",
          code: "missing_reward_config",
        },
        400
      );
    if (requirementType === "telegram_membership" && !seasonId)
      return jsonResponse(
        {
          error:
            "Telegram membership tasks must be linked to an active season.",
          code: "missing_season",
        },
        400
      );

    const { data: reward, error: rewardError } = await supabaseAdmin
      .from("reward_config")
      .select("id, type, currency_type, is_active")
      .eq("id", rewardConfigId)
      .single();
    if (rewardError || !reward || !reward.is_active)
      return jsonResponse(
        {
          error: "The selected reward is missing or inactive.",
          code: "invalid_reward_config",
        },
        400
      );

    if (reward.type === "currency") {
      if (!rewardPoolId)
        return jsonResponse(
          {
            error:
              "Currency task rewards require an active matching reward pool.",
            code: "missing_reward_pool",
          },
          400
        );
      const { data: pool, error: poolError } = await supabaseAdmin
        .from("reward_pools")
        .select("id, currency, season_id, is_active")
        .eq("id", rewardPoolId)
        .single();
      if (
        poolError ||
        !pool ||
        !pool.is_active ||
        String(pool.currency).toLowerCase() !==
          String(reward.currency_type).toLowerCase()
      ) {
        return jsonResponse(
          {
            error:
              "The selected reward pool is inactive or does not match the reward currency.",
            code: "invalid_reward_pool",
          },
          400
        );
      }
      if (seasonId && pool.season_id && pool.season_id !== seasonId) {
        return jsonResponse(
          {
            error: "The selected reward pool belongs to a different season.",
            code: "reward_pool_season_mismatch",
          },
          400
        );
      }
    } else if (rewardPoolId) {
      return jsonResponse(
        {
          error: "Only currency rewards may be assigned a reward pool.",
          code: "unexpected_reward_pool",
        },
        400
      );
    }

    if (seasonId) {
      const { data: season, error: seasonError } = await supabaseAdmin
        .from("seasons")
        .select("id, is_active")
        .eq("id", seasonId)
        .single();
      if (seasonError || !season || !season.is_active)
        return jsonResponse(
          {
            error: "The selected season is missing or inactive.",
            code: "invalid_season",
          },
          400
        );
    }

    const telegramChatId =
      typeof telegramTarget?.chatId === "string"
        ? telegramTarget.chatId.trim()
        : "";
    const telegramChatLabel = nonEmptyText(telegramTarget?.chatLabel, 80);
    const telegramJoinUrl = validTelegramJoinUrl(telegramTarget?.joinUrl);
    if (
      requirementType === "telegram_membership" &&
      (!TELEGRAM_CHAT_ID_PATTERN.test(telegramChatId) ||
        !telegramChatLabel ||
        !telegramJoinUrl)
    ) {
      return jsonResponse(
        {
          error:
            "Telegram task requires a negative group or channel ID, display label, and https://t.me/ join link.",
          code: "invalid_telegram_target",
        },
        400
      );
    }
    const socialProvider = manualSocialTarget?.provider;
    if (requirementType === "manual_social_evidence" && isExternalTaskProvider(socialProvider) && !externalTaskReviewEnabled) return jsonResponse({ error: "This manual-review provider is not enabled on this server yet. The staged database change and review/claim acceptance must be completed first.", code: "external_tasks_not_ready" }, 409);
    const socialTarget = normalizeManualTaskTarget(socialProvider, manualSocialTarget?.targetIdentifier, manualSocialTarget?.targetUrl);
    const socialIdentifier = socialTarget?.identifier;
    const socialTargetLabel = nonEmptyText(manualSocialTarget?.targetLabel, 80);
    const socialTargetUrl = socialTarget?.url;
    const socialInstructions =
      typeof manualSocialTarget?.instructions === "string"
        ? manualSocialTarget.instructions.trim().slice(0, 500) || null
        : null;
    if (
      requirementType === "manual_social_evidence" &&
      (!socialProvider ||
        !socialIdentifier ||
        !socialTargetLabel ||
        !socialTargetUrl)
    ) {
      return jsonResponse(
        {
          error:
            "Manual review tasks require a supported provider, matching account or public domain, display label, and valid HTTPS target link.",
          code: "invalid_social_target",
        },
        400
      );
    }
    if (requirementType === "telegram_membership" && isActive) {
      try {
        await assertTelegramBotCanVerify(telegramChatId);
      } catch (error) {
        return jsonResponse(
          {
            error:
              error instanceof Error
                ? error.message
                : "Telegram target verification failed.",
            code: "telegram_bot_not_ready",
          },
          409
        );
      }
    }

    const record = {
      code,
      title,
      description: description || null,
      frequency,
      requirement_type: requirementType,
      requirement_value: requirementValue,
      reward_config_id: rewardConfigId,
      reward_pool_id: reward.type === "currency" ? rewardPoolId : null,
      season_id: seasonId,
      sort_order: Math.min(Math.max(sortOrder, 0), 9999),
      is_active: isActive,
    };
    const { data: taskId, error: atomicError } = await supabaseAdmin.rpc(
      "admin_upsert_task_atomic",
      {
        p_task: { ...record, id },
        p_telegram_target:
          requirementType === "telegram_membership"
            ? {
                chat_id: telegramChatId,
                chat_label: telegramChatLabel,
                join_url: telegramJoinUrl,
              }
            : null,
        p_social_target:
          requirementType === "manual_social_evidence"
            ? {
                provider: socialProvider,
                target_identifier: socialIdentifier,
                target_label: socialTargetLabel,
                target_url: socialTargetUrl,
                instructions: socialInstructions,
              }
            : null,
      }
    );
    if (atomicError || typeof taskId !== "string")
      return jsonResponse(
        {
          error: atomicError?.message ?? "Atomic task save failed",
          code: id ? "update_failed" : "create_failed",
        },
        400
      );
    const { data: persistedTask, error: persistedTaskError } =
      await supabaseAdmin
        .from("tasks")
        .select(
          "id, code, title, description, frequency, requirement_type, requirement_value, reward_config_id, reward_pool_id, season_id, is_active, sort_order, created_at, updated_at, reward_config:reward_config_id(id, code, label, type, currency_type, amount, xp_amount), reward_pool:reward_pool_id(id, name, category, currency, season_id, is_active), season:season_id(id, name, is_active), telegram_target:telegram_task_targets(chat_id, chat_label, join_url), manual_social_target:manual_social_task_targets(provider, target_identifier, target_label, target_url, instructions)"
        )
        .eq("id", taskId)
        .single();
    if (persistedTaskError || !persistedTask)
      return jsonResponse(
        {
          error:
            "Task was saved but could not be read back from production. Refresh and verify before using it.",
          code: "readback_failed",
        },
        500
      );
    await auditLog(id ? "tasks.update" : "tasks.create", taskId, persistedTask);
    return jsonResponse({ task: persistedTask });
  }

  if (mode === "set_active") {
    if (!canEdit)
      return jsonResponse(
        { error: "Permission denied", code: "permission_denied" },
        403
      );
    const taskId = typeof body.taskId === "string" ? body.taskId : "";
    const isActive = body.isActive;
    if (!taskId || typeof isActive !== "boolean")
      return jsonResponse(
        { error: "taskId and isActive are required", code: "missing_fields" },
        400
      );
    const { data: existingTask, error: existingTaskError } = await supabaseAdmin
      .from("tasks")
      .select(
        "id, requirement_type, telegram_target:telegram_task_targets(chat_id), manual_social_target:manual_social_task_targets(provider)"
      )
      .eq("id", taskId)
      .single();
    if (existingTaskError || !existingTask)
      return jsonResponse(
        { error: "Task was not found.", code: "task_not_found" },
        404
      );
    const existingTarget = Array.isArray(existingTask.telegram_target)
      ? existingTask.telegram_target[0]
      : existingTask.telegram_target;
    const existingSocialTarget = Array.isArray(existingTask.manual_social_target) ? existingTask.manual_social_target[0] : existingTask.manual_social_target;
    if (isActive && isExternalTaskProvider(existingSocialTarget?.provider) && !externalTaskReviewEnabled) return jsonResponse({ error: "This manual-review provider is not enabled on this server yet. The staged database change and review/claim acceptance must be completed first.", code: "external_tasks_not_ready" }, 409);
    if (isActive && existingTask.requirement_type === "telegram_membership") {
      if (
        !existingTarget?.chat_id ||
        !TELEGRAM_CHAT_ID_PATTERN.test(String(existingTarget.chat_id))
      )
        return jsonResponse(
          {
            error: "This Telegram task has no valid group or channel target.",
            code: "invalid_telegram_target",
          },
          409
        );
      try {
        await assertTelegramBotCanVerify(String(existingTarget.chat_id));
      } catch (error) {
        return jsonResponse(
          {
            error:
              error instanceof Error
                ? error.message
                : "Telegram target verification failed.",
            code: "telegram_bot_not_ready",
          },
          409
        );
      }
    }
    // Activation is checked again on the server because the browser's task
    // filter and draft state are display helpers, never permission boundaries.
    const { data, error } = await supabaseAdmin
      .from("tasks")
      .update({ is_active: isActive })
      .eq("id", taskId)
      .select("id, code, title, is_active")
      .single();
    if (error)
      return jsonResponse({ error: error.message, code: "update_failed" }, 400);
    await auditLog("tasks.set_active", taskId, { isActive });
    return jsonResponse({ task: data });
  }

  return jsonResponse({ error: "Unknown mode", code: "unknown_mode" }, 400);
});
