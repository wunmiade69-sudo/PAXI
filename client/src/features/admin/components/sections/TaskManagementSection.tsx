// PAXI Admin Design: preserve the established dark-gold command console with compact, mobile-safe task controls.
import { useCallback, useEffect, useMemo, useRef, useState, type JSX } from "react";
import {
  Button,
  Card,
  CardContent,
  Input,
  SkeletonLoader,
} from "@/shared/components/ui";
import {
  adminTaskService,
  type AdminRewardConfig,
  type AdminRewardPool,
  type AdminSocialEvidence,
  type AdminTaskAnalytics,
  type AdminTaskRecord,
  type TaskDraft,
} from "../../services/adminTaskService";
import { taskCodeForTitle } from "./taskDraft";
import { useAdminStore } from "@stores/adminStore";
import { TASK_TEMPLATES, applyTaskTemplate } from './taskTemplates';
import { rewardCurrencyLabel } from '@/shared/utils/rewardCurrency';
import { MANUAL_TASK_PROVIDER_LABELS, type ManualTaskProvider } from '@/features/tasks/types/task.types';

const REQUIREMENTS = [
  { value: "daily_checkin", label: "Daily check-in completed" },
  { value: "mining_claim", label: "Mining claim completed" },
  { value: "telegram_membership", label: "Verified Telegram membership" },
  {
    value: "manual_social_evidence",
    label: "Manual screenshot review (social, bot or website)",
  },
] as const;

const SELECT_CLASS =
  "h-10 w-full rounded-lg border border-paper/15 bg-ink px-3 text-sm text-paper focus:border-gold/60 focus:outline-none";
const TEXTAREA_CLASS =
  "w-full rounded-lg border border-paper/15 bg-ink px-3 py-2 text-sm text-paper placeholder:text-mist/70 focus:border-gold/60 focus:outline-none";

const emptyDraft = (): TaskDraft => ({
  code: "task_new",
  title: "",
  description: "",
  frequency: "daily",
  requirementType: "daily_checkin",
  requirementValue: 1,
  rewardConfigId: "",
  rewardPoolId: "",
  seasonId: "",
  sortOrder: 0,
  isActive: false,
  telegramTarget: { chatId: "", chatLabel: "", joinUrl: "" },
  manualSocialTarget: {
    provider: "x",
    targetIdentifier: "",
    targetLabel: "",
    targetUrl: "",
    instructions: "",
  },
});

function rewardSummary(reward: AdminRewardConfig): string {
  if (reward.type === "currency")
    return `${reward.amount ?? 0} ${rewardCurrencyLabel(reward.currency_type)}`.trim();
  if (reward.type === "xp") return `${reward.xp_amount ?? 0} XP`;
  return "Item reward";
}

function evidenceProviderLabel(item: AdminSocialEvidence): string {
  const provider = item.task?.social_target?.[0]?.provider;
  return provider ? MANUAL_TASK_PROVIDER_LABELS[provider] : 'Manual task';
}

function providerIdentifierLabel(provider: ManualTaskProvider): string {
  switch (provider) {
    case 'website': return 'Website domain';
    case 'telegram_bot': return 'Telegram bot or Mini App username';
    case 'reddit': return 'Subreddit';
    case 'linkedin': return 'LinkedIn profile or company slug';
    case 'facebook': return 'Facebook page, profile or group ID';
    case 'tiktok': return 'TikTok username';
    case 'youtube': return 'YouTube handle or channel/video ID';
    default: return 'X account';
  }
}

function providerIdentifierPlaceholder(provider: ManualTaskProvider): string {
  switch (provider) {
    case 'website': return 'www.yoursite.com';
    case 'telegram_bot': return 'MyAgeApp or YourBot';
    case 'reddit': return 'PAXI';
    case 'linkedin': return 'paxi or company slug';
    case 'facebook': return 'PAXI or page slug';
    case 'tiktok': return 'PaxiWeb3';
    case 'youtube': return 'PaxiWeb3 or channel ID';
    default: return 'PaxiWeb3';
  }
}

function providerUrlPlaceholder(provider: ManualTaskProvider): string {
  switch (provider) {
    case 'website': return 'https://www.yoursite.com/mission';
    case 'telegram_bot': return 'https://t.me/MyAgeApp?startapp=payload or https://t.me/YourBot?start=paxi';
    case 'reddit': return 'https://www.reddit.com/r/PAXI/';
    case 'linkedin': return 'https://www.linkedin.com/company/paxi/';
    case 'facebook': return 'https://www.facebook.com/PAXI';
    case 'tiktok': return 'https://www.tiktok.com/@PaxiWeb3';
    case 'youtube': return 'https://www.youtube.com/@PaxiWeb3';
    default: return 'https://x.com/PaxiWeb3';
  }
}

export default function TaskManagementSection(): JSX.Element {
  const mutationLock = useRef(false);
  const canView = useAdminStore(state => state.hasPermission("tasks", "view"));
  const canEdit = useAdminStore(state => state.hasPermission("tasks", "view") && state.hasPermission("tasks", "edit"));
  const [tasks, setTasks] = useState<AdminTaskRecord[]>([]);
  const [rewards, setRewards] = useState<AdminRewardConfig[]>([]);
  const [pools, setPools] = useState<AdminRewardPool[]>([]);
  const [seasons, setSeasons] = useState<Array<{ id: string; name: string }>>(
    []
  );
  const [evidence, setEvidence] = useState<AdminSocialEvidence[]>([]);
  const [analytics, setAnalytics] = useState<AdminTaskAnalytics[]>([]);
  const [manualEvidenceProviders, setManualEvidenceProviders] = useState<ManualTaskProvider[]>(['x', 'reddit', 'telegram_bot', 'website', 'linkedin', 'facebook', 'tiktok', 'youtube']);
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});
  const [reviewingEvidenceId, setReviewingEvidenceId] = useState<string | null>(
    null
  );
  const [draft, setDraft] = useState<TaskDraft>(emptyDraft);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [taskSearch, setTaskSearch] = useState("");
  const [taskStatusFilter, setTaskStatusFilter] = useState<"all" | "active" | "inactive">("all");
  const [taskFrequencyFilter, setTaskFrequencyFilter] = useState<"all" | AdminTaskRecord["frequency"]>("all");

  const load = useCallback(async () => {
    if (!canView) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [catalogue, pendingEvidence, engagement] = await Promise.all([
        adminTaskService.getCatalogue(),
        adminTaskService.getSocialEvidence(),
        adminTaskService.getTaskAnalytics().catch(() => []),
      ]);
      setTasks(catalogue.tasks);
      setRewards(catalogue.rewards);
      setPools(catalogue.pools);
      setSeasons(catalogue.seasons.map(({ id, name }) => ({ id, name })));
      setEvidence(pendingEvidence);
      setAnalytics(engagement);
      setManualEvidenceProviders(catalogue.manualEvidenceProviders ?? ['x', 'reddit', 'telegram_bot', 'website', 'linkedin', 'facebook', 'tiktok', 'youtube']);
      setDraft(current =>
        current.seasonId || !catalogue.seasons[0]
          ? current
          : { ...current, seasonId: catalogue.seasons[0].id }
      );
    } catch (error) {
      setMessage({
        type: "error",
        text:
          error instanceof Error ? error.message : "Tasks could not be loaded.",
      });
    } finally {
      setLoading(false);
    }
  }, [canView]);

  useEffect(() => {
    void load();
  }, [load]);

  const selectedReward = useMemo(
    () => rewards.find(reward => reward.id === draft.rewardConfigId) ?? null,
    [draft.rewardConfigId, rewards]
  );
  const eligiblePools = useMemo(
    () =>
      selectedReward?.type === "currency"
        ? pools.filter(
            pool =>
              pool.is_active &&
              pool.currency.toLowerCase() ===
                selectedReward.currency_type?.toLowerCase() &&
              (!draft.seasonId ||
                !pool.season_id ||
                pool.season_id === draft.seasonId)
          )
        : [],
    [draft.seasonId, pools, selectedReward]
  );

  // A single matching pool is the safe default for the common upload path.
  // The server still re-checks currency, activity, funding, and season scope.
  useEffect(() => {
    const onlyPool = eligiblePools.length === 1 ? eligiblePools[0] : undefined;
    if (
      selectedReward?.type === "currency" &&
      onlyPool &&
      draft.rewardPoolId !== onlyPool.id
    ) {
      updateDraft("rewardPoolId", onlyPool.id);
    }
  }, [draft.rewardPoolId, eligiblePools, selectedReward?.type]);

  // These filters only change the administrator's view. The server remains the
  // authority for task visibility, activation, permissions, and reward claims.
  const filteredTasks = useMemo(() => {
    const query = taskSearch.trim().toLowerCase();
    return tasks.filter(task => {
      const matchesSearch =
        !query ||
        [task.title, task.code, task.description ?? "", task.requirement_type]
          .join(" ")
          .toLowerCase()
          .includes(query);
      const matchesStatus =
        taskStatusFilter === "all" ||
        (taskStatusFilter === "active" ? task.is_active : !task.is_active);
      const matchesFrequency =
        taskFrequencyFilter === "all" || task.frequency === taskFrequencyFilter;
      return matchesSearch && matchesStatus && matchesFrequency;
    });
  }, [taskFrequencyFilter, taskSearch, taskStatusFilter, tasks]);

  const updateDraft = <K extends keyof TaskDraft>(
    key: K,
    value: TaskDraft[K]
  ) => setDraft(current => ({ ...current, [key]: value }));
  const updateTitle = (title: string) =>
    setDraft(current => ({
      ...current,
      title,
      code:
        !current.id &&
        (!current.code || current.code === taskCodeForTitle(current.title))
          ? taskCodeForTitle(title)
          : current.code,
    }));
  const updateRequirement = (requirementType: TaskDraft["requirementType"]) =>
    setDraft(current =>
      requirementType === "telegram_membership" ||
      requirementType === "manual_social_evidence"
        ? {
            ...current,
            requirementType,
            frequency: "one_time",
            requirementValue: 1,
          }
        : {
            ...current,
            requirementType,
            frequency:
              current.frequency === "one_time" ? "daily" : current.frequency,
          }
    );
  const reset = () => {
    setDraft(emptyDraft());
    setAdvancedOpen(false);
    setMessage(null);
  };
  const edit = (task: AdminTaskRecord) => {
    if (!canEdit) return;
    setDraft({
      id: task.id,
      code: task.code,
      title: task.title,
      description: task.description ?? "",
      frequency: task.frequency,
      requirementType: task.requirement_type,
      requirementValue: Number(task.requirement_value),
      rewardConfigId: task.reward_config_id,
      rewardPoolId: task.reward_pool_id ?? "",
      seasonId: task.season_id ?? "",
      sortOrder: task.sort_order,
      isActive: task.is_active,
      telegramTarget: task.telegram_target?.[0]
        ? {
            chatId: task.telegram_target[0].chat_id,
            chatLabel: task.telegram_target[0].chat_label,
            joinUrl: task.telegram_target[0].join_url,
          }
        : { chatId: "", chatLabel: "", joinUrl: "" },
      manualSocialTarget: task.manual_social_target?.[0]
        ? {
            provider: task.manual_social_target[0].provider,
            targetIdentifier: task.manual_social_target[0].target_identifier,
            targetLabel: task.manual_social_target[0].target_label,
            targetUrl: task.manual_social_target[0].target_url,
            instructions: task.manual_social_target[0].instructions ?? "",
          }
        : {
            provider: "x",
            targetIdentifier: "",
            targetLabel: "",
            targetUrl: "",
            instructions: "",
          },
    });
    setAdvancedOpen(true);
    setMessage(null);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const save = async () => {
    if (!canEdit || saving || mutationLock.current) return;
    if (!draft.title.trim() || !selectedReward) {
      setMessage({ type: 'error', text: 'Add a task title and select an active reward before saving.' });
      return;
    }
    if (selectedReward.type === 'currency' && !eligiblePools.some((pool) => pool.id === draft.rewardPoolId)) {
      setMessage({ type: 'error', text: 'Select an active payout pool with the same currency and a compatible season.' });
      return;
    }
    if (draft.requirementType === 'manual_social_evidence' && !manualEvidenceProviders.includes(draft.manualSocialTarget?.provider ?? 'x')) {
      setMessage({ type: 'error', text: 'This task provider is not enabled on the connected server. Complete the staged schema and review acceptance before enabling it.' });
      return;
    }
    mutationLock.current = true;
    setSaving(true);
    setMessage(null);
    try {
      await adminTaskService.upsertTask(draft);
      setMessage({
        type: "success",
        text: draft.id ? "Task updated. Existing progress and claims are preserved." : draft.isActive ? "Task created and active." : "Draft saved. Review the task, then activate it from the catalogue.",
      });
      setDraft(emptyDraft());
      setAdvancedOpen(false);
      await load();
    } catch (error) {
      setMessage({
        type: "error",
        text:
          error instanceof Error ? error.message : "Task could not be saved.",
      });
    } finally {
      mutationLock.current = false;
      setSaving(false);
    }
  };
  const toggle = async (task: AdminTaskRecord) => {
    if (!canEdit || mutationLock.current) return;
    mutationLock.current = true;
    try {
      await adminTaskService.setActive(task.id, !task.is_active);
      setMessage({
        type: "success",
        text: `${task.title} is now ${task.is_active ? "inactive" : "active"}.`,
      });
      await load();
    } catch (error) {
      setMessage({
        type: "error",
        text:
          error instanceof Error
            ? error.message
            : "Task status could not be changed.",
      });
    } finally { mutationLock.current = false; }
  };
  const reviewEvidence = async (
    item: AdminSocialEvidence,
    action: "approved" | "rejected"
  ) => {
    if (!canEdit || reviewingEvidenceId || mutationLock.current) return;
    if (action === "rejected" && !reviewNotes[item.id]?.trim()) {
      setMessage({ type: "error", text: "Add a review note explaining why the evidence is rejected." });
      return;
    }
    mutationLock.current = true;
    setReviewingEvidenceId(item.id);
    setMessage(null);
    try {
      await adminTaskService.reviewSocialEvidence(
        item.id,
        action,
        reviewNotes[item.id] ?? ""
      );
      setMessage({
        type: "success",
        text:
          action === "approved"
            ? "Screenshot approved. The player can now claim the reward."
            : "Screenshot rejected.",
      });
      setReviewNotes(current => {
        const next = { ...current };
        delete next[item.id];
        return next;
      });
      await load();
    } catch (error) {
      setMessage({
        type: "error",
        text:
          error instanceof Error
            ? error.message
            : "Evidence could not be reviewed.",
      });
    } finally {
      mutationLock.current = false;
      setReviewingEvidenceId(null);
    }
  };

  if (!canView) {
    return <p role="status" className="text-sm text-mist">Tasks → View is required to access the task catalogue and evidence queue.</p>;
  }

  if (loading)
    return (
      <div className="space-y-4">
        <SkeletonLoader variant="card" height="h-72" />
        <SkeletonLoader variant="card" height="h-40" />
      </div>
    );

  return (
    <div className="space-y-5">
      {message && (
        <p
          role="status"
          className={`rounded-lg px-3 py-2 text-xs ${message.type === "success" ? "bg-success/10 text-success" : "bg-danger/10 text-danger"}`}
        >
          {message.text}
        </p>
      )}
      {!canEdit && (
        <p role="status" className="rounded-lg bg-ink px-3 py-2 text-sm text-mist">
          Read-only task access. Tasks → Edit is required to create, edit, activate, deactivate, or review evidence.
        </p>
      )}
      <details className="rounded-xl border border-paper/10 bg-surface p-4 text-sm">
        <summary className="min-h-11 cursor-pointer font-semibold text-paper">How to publish and control tasks</summary>
        <ol className="mt-2 list-decimal space-y-2 pl-5 leading-6 text-mist">
          <li>Create a reward budget in Reward Pools. Choose the same asset as the reward: PTS, PAXI or USDT. A budget allocation is not an on-chain deposit.</li>
          <li>Choose a task template, write clear player instructions, then select an active reward and compatible payout pool.</li>
          <li>Preview the task and save it as an inactive draft. Check the pool budget before activating it from the catalogue.</li>
          <li>Telegram channel/group membership uses Telegram verification. Bot, website and social-network missions use private screenshot evidence and manual admin review; a click or screenshot alone never completes a task.</li>
          <li>Do not create rewards for likes, follows, subscriptions, shares, comments, views or other artificial engagement metrics. Use legitimate research, learning, feedback or first-party website missions instead.</li>
          <li>Deactivate to stop offering a task. Edit the existing record rather than recreating it; progress and reward history must be preserved.</li>
        </ol>
        <p className="mt-3 text-xs text-mist">Tasks → View opens the catalogue. Tasks → Edit controls saving, activation and evidence review. The server checks permissions again on every request.</p>
      </details>
      <Card variant="default" padding="md">
        <CardContent className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-sm font-semibold text-paper">Task engagement analytics</p>
              <p className="mt-1 text-xs text-mist">Last 30 days · authenticated task views, starts and server-confirmed outcomes</p>
            </div>
            <Button type="button" variant="secondary" size="sm" onClick={() => void load()}>Refresh</Button>
          </div>
          {(() => {
            const totals = analytics.reduce((sum, row) => ({
              views: sum.views + row.views,
              attempts: sum.attempts + row.attempts,
              submissions: sum.submissions + row.evidence_submissions,
              approved: sum.approved + row.approvals,
              completed: sum.completed + row.completions,
              claimed: sum.claimed + row.rewards_claimed,
            }), { views: 0, attempts: 0, submissions: 0, approved: 0, completed: 0, claimed: 0 });
            return <>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
                {[
                  ["Task views", totals.views],
                  ["Attempts", totals.attempts],
                  ["Evidence", totals.submissions],
                  ["Approved", totals.approved],
                  ["Completed", totals.completed],
                  ["Rewards claimed", totals.claimed],
                ].map(([label, value]) => (
                  <div key={label} className="rounded-lg bg-ink px-3 py-2">
                    <p className="text-[10px] uppercase tracking-wide text-mist">{label}</p>
                    <p className="mt-1 text-lg font-semibold tabular-nums text-paper">{Number(value).toLocaleString()}</p>
                  </div>
                ))}
              </div>
              {analytics.length === 0 ? (
                <p className="rounded-lg bg-ink px-3 py-3 text-xs leading-relaxed text-mist">No engagement events are recorded yet. Views and attempts will appear as authenticated users open task cards and start tasks. Evidence and completion counts are recorded directly from server-side status changes.</p>
              ) : (
                <div className="overflow-x-auto rounded-lg border border-paper/10">
                  <table className="w-full min-w-[680px] text-left text-xs">
                    <thead className="bg-ink text-mist"><tr>
                      <th className="px-3 py-2 font-medium">Task / provider</th>
                      <th className="px-3 py-2 text-right font-medium">Views</th>
                      <th className="px-3 py-2 text-right font-medium">Attempts</th>
                      <th className="px-3 py-2 text-right font-medium">Unique viewers</th>
                      <th className="px-3 py-2 text-right font-medium">Unique users</th>
                      <th className="px-3 py-2 text-right font-medium">Start rate</th>
                      <th className="px-3 py-2 text-right font-medium">Submitted</th>
                      <th className="px-3 py-2 text-right font-medium">Approved</th>
                      <th className="px-3 py-2 text-right font-medium">Rejected</th>
                    </tr></thead>
                    <tbody>{analytics.map(row => (
                      <tr key={row.task_id} className="border-t border-paper/10">
                        <td className="px-3 py-2"><span className="block font-medium text-paper">{row.task_title}</span><span className="text-[10px] text-mist">{row.provider}</span></td>
                        <td className="px-3 py-2 text-right tabular-nums text-mist">{row.views.toLocaleString()}</td>
                        <td className="px-3 py-2 text-right tabular-nums text-paper">{row.attempts.toLocaleString()}</td>
                        <td className="px-3 py-2 text-right tabular-nums text-mist">{row.unique_viewers.toLocaleString()}</td>
                        <td className="px-3 py-2 text-right tabular-nums text-mist">{row.unique_attempting_users.toLocaleString()}</td>
                        <td className="px-3 py-2 text-right tabular-nums text-mist">{row.unique_viewers > 0 ? `${Math.round((row.unique_attempting_users / row.unique_viewers) * 100)}%` : "—"}</td>
                        <td className="px-3 py-2 text-right tabular-nums text-mist">{row.evidence_submissions.toLocaleString()}</td>
                        <td className="px-3 py-2 text-right tabular-nums text-success">{row.approvals.toLocaleString()}</td>
                        <td className="px-3 py-2 text-right tabular-nums text-danger">{row.rejections.toLocaleString()}</td>
                      </tr>
                    ))}</tbody>
                  </table>
                </div>
              )}
              <p className="text-[10px] leading-relaxed text-mist/75">Attempts count distinct start events, throttled to reduce accidental double taps and spam. Unique users are distinct PAXI accounts, not a count of raw taps. This report does not expose user IDs, IP addresses, private screenshots or Telegram authentication data.</p>
            </>;
          })()}
        </CardContent>
      </Card>
      {canEdit && (
      <Card variant="default" padding="md">
        <CardContent className="space-y-4">
          <div>
            <p className="text-sm font-semibold text-paper">Task builder</p>
            <p className="mt-1 text-xs leading-relaxed text-mist">
              Add a task in a few quick steps. IDs and display order stay hidden
              unless you open advanced settings.
            </p>
          </div>
          {!draft.id && <div className="space-y-2">
            <p className="text-xs font-medium text-mist">Start with a supported action. Templates keep your title, instructions and reward selection.</p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {TASK_TEMPLATES.map((template) => <Button key={template.id} variant="secondary" size="sm" disabled={saving || Boolean(template.provider && !manualEvidenceProviders.includes(template.provider))}
                onClick={() => setDraft((current) => applyTaskTemplate(current, template.id))}>{template.label}</Button>)}
            </div>
            <p className="text-xs leading-5 text-mist">These providers use manual screenshot review. A task is not completed and its reward is not released until an authorized reviewer approves the evidence.</p>
          </div>}
          <div className="rounded-xl border border-gold/15 bg-ink/40 p-3.5 sm:p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-gold">
                  Quick setup
                </p>
                <p className="mt-1 text-xs leading-relaxed text-mist">
                  Pick what players do, how often it runs, and the reward.
                </p>
              </div>
              <Button
                variant="secondary"
                size="sm"
                aria-expanded={advancedOpen}
                onClick={() => setAdvancedOpen(open => !open)}
              >
                {advancedOpen ? "Hide advanced" : "Advanced settings"}
              </Button>
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-xs text-mist sm:col-span-2">
                <span>Player-facing title</span>
                <Input
                  value={draft.title}
                  onChange={event => updateTitle(event.target.value)}
                  placeholder="Check in today"
                  maxLength={90}
                  autoFocus={!draft.id}
                />
              </label>
              <label className="space-y-1 text-xs text-mist">
                <span>Player action</span>
                <select
                  value={draft.requirementType}
                  onChange={event =>
                    updateRequirement(
                      event.target.value as TaskDraft["requirementType"]
                    )
                  }
                  className={SELECT_CLASS}
                >
                  {REQUIREMENTS.map(requirement => (
                    <option key={requirement.value} value={requirement.value}>
                      {requirement.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1 text-xs text-mist">
                <span>Cadence</span>
                <select
                  value={draft.frequency}
                  onChange={event =>
                    updateDraft(
                      "frequency",
                      event.target.value as TaskDraft["frequency"]
                    )
                  }
                  disabled={
                    draft.requirementType === "telegram_membership" ||
                    draft.requirementType === "manual_social_evidence"
                  }
                  className={SELECT_CLASS}
                >
                  <option value="daily">Daily</option>
                  <option value="weekly">Weekly</option>
                  <option value="one_time">One-time community task</option>
                </select>
              </label>
              <label className="space-y-1 text-xs text-mist sm:col-span-2">
                <span>Active reward</span>
                <select
                  value={draft.rewardConfigId}
                  onChange={event => {
                    updateDraft("rewardConfigId", event.target.value);
                    updateDraft("rewardPoolId", "");
                  }}
                  className={SELECT_CLASS}
                >
                  <option value="">Select an active reward…</option>
                  {rewards.map(reward => (
                    <option key={reward.id} value={reward.id}>
                      {reward.label} · {rewardSummary(reward)}
                    </option>
                  ))}
                </select>
              </label>
              {selectedReward?.type === "currency" && (
                <label className="space-y-1 text-xs text-mist sm:col-span-2">
                  <span className="flex items-center justify-between gap-2">
                    <span>Payout pool</span>
                    <button
                      type="button"
                      onClick={() => void load()}
                      className="text-[11px] font-semibold text-gold hover:text-paper"
                    >
                      Refresh pools
                    </button>
                  </span>
                  <select
                    value={draft.rewardPoolId}
                    onChange={event =>
                      updateDraft("rewardPoolId", event.target.value)
                    }
                    className={SELECT_CLASS}
                  >
                    <option value="">
                      Select active{" "}
                      {rewardCurrencyLabel(selectedReward.currency_type)} pool…
                    </option>
                    {eligiblePools.map(pool => (
                      <option key={pool.id} value={pool.id}>
                        {pool.name} · {pool.category}
                      </option>
                    ))}
                  </select>
                  <span className="mt-1 block text-[11px] leading-relaxed text-mist/70">
                    Active {rewardCurrencyLabel(selectedReward.currency_type)} pools
                    are matched automatically. If you just created one, use
                    Refresh pools; the server confirms the final match when
                    you save. Funding is enforced when rewards are paid; matching a pool does not reserve its balance.
                  </span>
                  {eligiblePools.length === 0 && (
                    <span className="mt-2 block rounded-lg border border-warning/20 bg-warning/5 px-2.5 py-2 text-[11px] leading-relaxed text-warning">
                      No matching active pool is available for this reward and
                      season. Create or activate a {rewardCurrencyLabel(selectedReward.currency_type)} pool in Reward Pools, then refresh.
                    </span>
                  )}
                </label>
              )}
              <label className="space-y-1 text-xs text-mist sm:col-span-2">
                <span>
                  Player instructions{" "}
                  <span className="text-mist/70">(optional)</span>
                </span>
                <textarea
                  value={draft.description}
                  onChange={event =>
                    updateDraft("description", event.target.value)
                  }
                  placeholder="Tell players what to do."
                  maxLength={280}
                  rows={2}
                  className={TEXTAREA_CLASS}
                />
              </label>
            </div>
          </div>

          {advancedOpen && (
            <div className="rounded-xl border border-paper/10 bg-ink/25 p-3.5 sm:p-4">
              <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-mist">
                Advanced task settings
              </p>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <label className="space-y-1 text-xs text-mist">
                  <span>
                    Internal code{" "}
                    <span className="text-mist/70">(auto-generated)</span>
                  </span>
                  <Input
                    value={draft.code}
                    onChange={event => updateDraft("code", event.target.value)}
                    placeholder="daily_checkin_bonus"
                    maxLength={64}
                  />
                </label>
                <label className="space-y-1 text-xs text-mist">
                  <span>Completions required</span>
                  <Input
                    type="number"
                    min="1"
                    max="100000"
                    disabled={
                      draft.requirementType === "telegram_membership" ||
                      draft.requirementType === "manual_social_evidence"
                    }
                    value={draft.requirementValue}
                    onChange={event =>
                      updateDraft(
                        "requirementValue",
                        Number(event.target.value)
                      )
                    }
                  />
                </label>
                <label className="space-y-1 text-xs text-mist">
                  <span>Display order</span>
                  <Input
                    type="number"
                    min="0"
                    max="9999"
                    value={draft.sortOrder}
                    onChange={event =>
                      updateDraft("sortOrder", Number(event.target.value))
                    }
                  />
                </label>
                <label className="space-y-1 text-xs text-mist">
                  <span>
                    Active season{" "}
                    <span className="text-mist/70">(optional)</span>
                  </span>
                  <select
                    value={draft.seasonId}
                    onChange={event => {
                      updateDraft("seasonId", event.target.value);
                      updateDraft("rewardPoolId", "");
                    }}
                    className={SELECT_CLASS}
                  >
                    <option value="">No season link</option>
                    {seasons.map(season => (
                      <option key={season.id} value={season.id}>
                        {season.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </div>
          )}

          {draft.requirementType === "telegram_membership" && (
            <div className="space-y-3 rounded-xl border border-gold/25 bg-ink/70 p-3 sm:col-span-2">
              <p className="text-xs leading-relaxed text-mist">
                The PAXI bot must be an admin in this channel or group. Players
                get the reward only after Telegram confirms membership.
              </p>
              <div className="grid gap-3 sm:grid-cols-3">
                <label className="space-y-1 text-xs text-mist">
                  <span>Numeric chat ID</span>
                  <Input
                    value={draft.telegramTarget?.chatId ?? ""}
                    onChange={event =>
                      setDraft(current => ({
                        ...current,
                        telegramTarget: {
                          ...(current.telegramTarget ?? {
                            chatId: "",
                            chatLabel: "",
                            joinUrl: "",
                          }),
                          chatId: event.target.value,
                        },
                      }))
                    }
                    placeholder="-100…"
                  />
                </label>
                <label className="space-y-1 text-xs text-mist">
                  <span>Player-facing name</span>
                  <Input
                    value={draft.telegramTarget?.chatLabel ?? ""}
                    onChange={event =>
                      setDraft(current => ({
                        ...current,
                        telegramTarget: {
                          ...(current.telegramTarget ?? {
                            chatId: "",
                            chatLabel: "",
                            joinUrl: "",
                          }),
                          chatLabel: event.target.value,
                        },
                      }))
                    }
                    placeholder="PAXI Community"
                    maxLength={80}
                  />
                </label>
                <label className="space-y-1 text-xs text-mist">
                  <span>Join link</span>
                  <Input
                    type="url"
                    value={draft.telegramTarget?.joinUrl ?? ""}
                    onChange={event =>
                      setDraft(current => ({
                        ...current,
                        telegramTarget: {
                          ...(current.telegramTarget ?? {
                            chatId: "",
                            chatLabel: "",
                            joinUrl: "",
                          }),
                          joinUrl: event.target.value,
                        },
                      }))
                    }
                    placeholder="https://t.me/paxi…"
                  />
                </label>
              </div>
            </div>
          )}
          {draft.requirementType === "manual_social_evidence" && (
            <div className="space-y-3 rounded-xl border border-violet/25 bg-ink/70 p-3 sm:col-span-2">
              <p className="text-xs leading-relaxed text-mist">
                Players can submit one private screenshot. Telegram supports both bot start= links and Mini App startapp= links. Evidence stays under review until an authorized admin approves it.
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="space-y-1 text-xs text-mist">
                  <span>Network</span>
                  <select
                    value={draft.manualSocialTarget?.provider ?? "x"}
                    onChange={event =>
                      setDraft(current => ({
                        ...current,
                        manualSocialTarget: {
                          ...(current.manualSocialTarget ?? {
                            provider: "x",
                            targetIdentifier: "",
                            targetLabel: "",
                            targetUrl: "",
                            instructions: "",
                          }),
                            provider: event.target.value as ManualTaskProvider,
                        },
                      }))
                    }
                    className={SELECT_CLASS}
                  >
                    <option value="x">X</option>
                    <option value="reddit">Reddit</option>
                    <option value="telegram_bot" disabled={!manualEvidenceProviders.includes('telegram_bot')}>Telegram bot · manual review</option>
                    <option value="website" disabled={!manualEvidenceProviders.includes('website')}>Website · manual review</option>
                    <option value="linkedin" disabled={!manualEvidenceProviders.includes('linkedin')}>LinkedIn · manual review</option>
                    <option value="facebook" disabled={!manualEvidenceProviders.includes('facebook')}>Facebook · manual review</option>
                    <option value="tiktok" disabled={!manualEvidenceProviders.includes('tiktok')}>TikTok · manual review</option>
                    <option value="youtube" disabled={!manualEvidenceProviders.includes('youtube')}>YouTube · manual review</option>
                  </select>
                </label>
                <label className="space-y-1 text-xs text-mist">
                  <span>{providerIdentifierLabel(draft.manualSocialTarget?.provider ?? 'x')}</span>
                  <Input
                    value={draft.manualSocialTarget?.targetIdentifier ?? ""}
                    onChange={event =>
                      setDraft(current => ({
                        ...current,
                        manualSocialTarget: {
                          ...(current.manualSocialTarget ?? {
                            provider: "x",
                            targetIdentifier: "",
                            targetLabel: "",
                            targetUrl: "",
                            instructions: "",
                          }),
                          targetIdentifier: event.target.value,
                        },
                      }))
                    }
                    placeholder={providerIdentifierPlaceholder(draft.manualSocialTarget?.provider ?? 'x')}
                    maxLength={80}
                  />
                </label>
                <label className="space-y-1 text-xs text-mist">
                  <span>Player-facing name</span>
                  <Input
                    value={draft.manualSocialTarget?.targetLabel ?? ""}
                    onChange={event =>
                      setDraft(current => ({
                        ...current,
                        manualSocialTarget: {
                          ...(current.manualSocialTarget ?? {
                            provider: "x",
                            targetIdentifier: "",
                            targetLabel: "",
                            targetUrl: "",
                            instructions: "",
                          }),
                          targetLabel: event.target.value,
                        },
                      }))
                    }
                    placeholder="PAXI Community"
                    maxLength={80}
                  />
                </label>
                <label className="space-y-1 text-xs text-mist">
                  <span>Target link</span>
                  <Input
                    type="url"
                    value={draft.manualSocialTarget?.targetUrl ?? ""}
                    onChange={event =>
                      setDraft(current => ({
                        ...current,
                        manualSocialTarget: {
                          ...(current.manualSocialTarget ?? {
                            provider: "x",
                            targetIdentifier: "",
                            targetLabel: "",
                            targetUrl: "",
                            instructions: "",
                          }),
                          targetUrl: event.target.value,
                        },
                      }))
                    }
                    placeholder={providerUrlPlaceholder(draft.manualSocialTarget?.provider ?? 'x')}
                  />
                </label>
              </div>
              <label className="block space-y-1 text-xs text-mist">
                  <span>Manual review instructions (never request private credentials)</span>
                <textarea
                  value={draft.manualSocialTarget?.instructions ?? ""}
                  onChange={event =>
                    setDraft(current => ({
                      ...current,
                      manualSocialTarget: {
                        ...(current.manualSocialTarget ?? {
                          provider: "x",
                          targetIdentifier: "",
                          targetLabel: "",
                          targetUrl: "",
                          instructions: "",
                        }),
                        instructions: event.target.value,
                      },
                    }))
                  }
                  maxLength={500}
                  rows={2}
                  className={TEXTAREA_CLASS}
                  placeholder="Describe the research, learning or feedback outcome to submit. Never request passwords, recovery phrases, payment details, private messages or incentivized likes/follows/subscriptions/views."
                />
              </label>
            </div>
          )}

          <section className="rounded-xl border border-violet/20 bg-violet/5 p-4" aria-label="Player task preview">
            <p className="text-xs font-medium text-mist">Player preview · {draft.frequency.replace('_', '-')} · {draft.isActive ? 'Will be active' : 'Inactive draft'}</p>
            <h4 className="mt-2 break-words font-semibold text-paper">{draft.title || 'Your mission title'}</h4>
            <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-6 text-mist">{draft.description || 'Add instructions explaining what to do and how it is verified.'}</p>
            <p className="mt-3 text-sm font-semibold text-gold">{selectedReward ? rewardSummary(selectedReward) : 'Choose a reward'}</p>
            <p className="mt-1 text-xs text-mist">{REQUIREMENTS.find((item) => item.value === draft.requirementType)?.label}. Final eligibility and reward claims are verified by PAXI.</p>
            {draft.requirementType === 'manual_social_evidence' && <p className="mt-2 text-xs leading-5 text-mist">Destination: {draft.manualSocialTarget?.targetLabel || 'Add a target name'} · {MANUAL_TASK_PROVIDER_LABELS[draft.manualSocialTarget?.provider ?? 'x']}. Open link → complete the stated mission → submit private evidence → admin review → claim if approved. A click or screenshot alone never proves completion. Do not reward artificial engagement metrics.</p>}
          </section>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="flex items-center gap-2 text-xs text-paper">
              <input
                type="checkbox"
                checked={draft.isActive}
                onChange={event =>
                  updateDraft("isActive", event.target.checked)
                }
              />{" "}
              Activate immediately
            </label>
            <div className="flex gap-2">
              <Button
                variant="secondary"
                size="sm"
                onClick={reset}
                disabled={saving}
              >
                Clear
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={save}
                isLoading={saving}
              >
                {draft.id ? "Save task" : draft.isActive ? "Create active task" : "Save draft"}
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>
      )}

      <Card variant="default" padding="md">
        <CardContent className="space-y-3">
          <div>
            <p className="text-sm font-semibold text-paper">Existing tasks</p>
            <p className="mt-1 text-xs text-mist">
              Deactivate a task to hide it from players and stop new progress
              events. Past rewards are not altered.
            </p>
          </div>
          <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto_auto]">
            <Input
              value={taskSearch}
              onChange={event => setTaskSearch(event.target.value)}
              placeholder="Search title, code, or requirement"
              aria-label="Search tasks"
            />
            <select
              value={taskStatusFilter}
              onChange={event => setTaskStatusFilter(event.target.value as typeof taskStatusFilter)}
              className={SELECT_CLASS}
              aria-label="Filter tasks by status"
            >
              <option value="all">All statuses</option>
              <option value="active">Active only</option>
              <option value="inactive">Inactive only</option>
            </select>
            <select
              value={taskFrequencyFilter}
              onChange={event => setTaskFrequencyFilter(event.target.value as typeof taskFrequencyFilter)}
              className={SELECT_CLASS}
              aria-label="Filter tasks by frequency"
            >
              <option value="all">All frequencies</option>
              <option value="daily">Daily</option>
              <option value="weekly">Weekly</option>
              <option value="one_time">One-time</option>
            </select>
          </div>
          <p className="text-[11px] text-mist" role="status">
            Showing {filteredTasks.length} of {tasks.length} tasks
          </p>
          {tasks.length === 0 ? (
            <p className="rounded-lg bg-ink px-3 py-4 text-sm text-mist">
              No daily or weekly tasks have been configured yet.
            </p>
          ) : filteredTasks.length === 0 ? (
            <p className="rounded-lg bg-ink px-3 py-4 text-sm text-mist">
              No tasks match the current filters.
            </p>
          ) : (
            <div className="space-y-2">
              {filteredTasks.map(task => (
                <div
                  key={task.id}
                  className="rounded-xl border border-paper/10 bg-ink/60 p-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-semibold text-paper">{task.title}</p>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${task.is_active ? "bg-success/15 text-success" : "bg-paper/10 text-mist"}`}
                        >
                          {task.is_active ? "Active" : "Inactive"}
                        </span>
                        <span className="text-[10px] uppercase tracking-wide text-gold">
                          {task.frequency}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-mist">
                        {task.description ||
                          task.requirement_type.replace(/_/g, " ")}{" "}
                        · {task.requirement_value} required ·{" "}
                        {task.reward_config?.label ?? "Reward unavailable"}
                      </p>
                      <p className="mt-1 font-mono text-[10px] text-mist/80">
                        {task.code}
                      </p>
                    </div>
                    {canEdit && <div className="flex shrink-0 gap-2">
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => edit(task)}
                      >
                        Edit
                      </Button>
                      <Button
                        variant={task.is_active ? "secondary" : "primary"}
                        size="sm"
                        onClick={() => void toggle(task)}
                      >
                        {task.is_active ? "Deactivate" : "Activate"}
                      </Button>
                    </div>}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
      <Card variant="default" padding="md">
        <CardContent className="space-y-3">
          <div>
            <p className="text-sm font-semibold text-paper">
              Manual task evidence
            </p>
            <p className="mt-1 text-xs leading-relaxed text-mist">
              Private screenshots for social, bot and website missions stay pending until an eligible admin decides. Approval completes the task server-side; the player then claims the configured reward normally.
            </p>
          </div>
          {evidence.length === 0 ? (
            <p className="rounded-lg bg-ink px-3 py-4 text-sm text-mist">
              No screenshot evidence is awaiting review.
            </p>
          ) : (
            <div className="space-y-3">
              {evidence.map(item => (
                <div
                  key={item.id}
                  className="rounded-xl border border-violet/25 bg-ink/60 p-3"
                >
                  <div className="grid gap-3 sm:grid-cols-[132px_1fr]">
                    <div className="overflow-hidden rounded-lg border border-paper/10 bg-black/20">
                      {item.previewUrl ? (
                        <img
                          src={item.previewUrl}
                          alt={`Private evidence for ${item.task?.title ?? "social task"}`}
                          className="aspect-square w-full object-cover"
                        />
                      ) : (
                        <div className="flex aspect-square items-center justify-center px-3 text-center text-xs text-mist">
                          Preview unavailable
                        </div>
                      )}
                    </div>
                    <div className="min-w-0 space-y-2">
                      <div>
                        <p className="font-semibold text-paper">
                          {item.task?.title ?? "Manual task"}
                        </p>
                        <p className="mt-1 text-xs text-mist">
                          Player {item.user_id.slice(0, 8)}… · submitted{" "}
                          {new Date(item.submitted_at).toLocaleString()}
                        </p>
                        <p className="mt-1 text-xs text-violet">
                          {evidenceProviderLabel(item)}{" "}
                          ·{" "}
                          {item.task?.social_target?.[0]?.target_label ??
                            "Target"}
                        </p>
                      </div>
                      {canEdit && <>
                      <label className="block space-y-1 text-xs text-mist">
                        <span>Review note {`(required to reject)`}</span>
                        <textarea
                          value={reviewNotes[item.id] ?? ""}
                          onChange={event =>
                            setReviewNotes(current => ({
                              ...current,
                              [item.id]: event.target.value,
                            }))
                          }
                          maxLength={280}
                          rows={2}
                          className={TEXTAREA_CLASS}
                          placeholder="Optional approval note or clear rejection reason"
                        />
                      </label>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          size="sm"
                          variant="primary"
                          disabled={reviewingEvidenceId !== null}
                          isLoading={reviewingEvidenceId === item.id}
                          onClick={() => void reviewEvidence(item, "approved")}
                        >
                          Approve evidence
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={reviewingEvidenceId !== null || !reviewNotes[item.id]?.trim()}
                          onClick={() => void reviewEvidence(item, "rejected")}
                        >
                          Reject evidence
                        </Button>
                      </div>
                      </>}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
