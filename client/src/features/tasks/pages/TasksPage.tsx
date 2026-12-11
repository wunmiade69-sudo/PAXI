// PAXI Telegram-native dark console: compact action cards direct players to trusted server-authorized work, never simulate task completion locally.
import { type JSX, useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { TaskTimeline } from '../components/TaskTimeline';
import {
  useClaimTask,
  useSubmitSocialTaskEvidence,
  useTasksByFrequency,
  useVerifyTelegramTask,
} from "../hooks/useTasks";
import { MANUAL_TASK_PROVIDER_LABELS, type TaskFrequency, type TaskWithProgress } from "../types/task.types";
import { SkeletonLoader, EmptyState } from "@/shared/components/ui";
import { haptics, openTelegramLink } from "@/lib/telegram/telegramClient";
import { trackTaskEngagement, type TaskEngagementEvent, type TaskEngagementSource } from "../services/taskService";

function requiredAction(
  task: TaskWithProgress
): { label: string; destination: string; pendingLabel: string } | null {
  if (task.requirementType === "daily_checkin")
    return {
      label: "Open check-in",
      destination: "/checkin",
      pendingLabel: "Complete check-in",
    };
  if (task.requirementType === "mining_claim")
    return {
      label: "Open mining",
      destination: "/mining",
      pendingLabel: "Claim mining first",
    };
  return null;
}

function TaskRow({ task }: { task: TaskWithProgress }): JSX.Element {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const selected = searchParams.get('task') === task.id;
  const [linkError, setLinkError] = useState<string | null>(null);
  const [selectedEvidenceFile, setSelectedEvidenceFile] = useState<File | null>(null);
  const claimTask = useClaimTask();
  const verifyTelegramTask = useVerifyTelegramTask();
  const submitSocialEvidence = useSubmitSocialTaskEvidence();
  const rowRef = useRef<HTMLLIElement | null>(null);
  const viewedRecorded = useRef(false);
  const recordEngagement = (eventType: TaskEngagementEvent, source: TaskEngagementSource) => {
    void trackTaskEngagement(task.id, eventType, source).catch(() => undefined);
  };

  useEffect(() => {
    const element = rowRef.current;
    if (!element || viewedRecorded.current) return;
    const recordView = () => {
      if (viewedRecorded.current) return;
      viewedRecorded.current = true;
      void trackTaskEngagement(task.id, "viewed", "task_card").catch(() => undefined);
    };
    if (!("IntersectionObserver" in window)) {
      recordView();
      return;
    }
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting && entry.intersectionRatio >= 0.35)) {
        recordView();
        observer.disconnect();
      }
    }, { threshold: [0.35] });
    observer.observe(element);
    return () => observer.disconnect();
  }, [task.id]);

  const progress = Number(task.progress?.progress ?? 0);
  const requirement = Number(task.requirementValue);
  const percent =
    requirement > 0
      ? Math.min(100, Math.round((progress / requirement) * 100))
      : 0;
  const isCompleted = Boolean(task.progress?.completedAt);
  const isClaimed = Boolean(task.progress?.claimedAt);
  const isTelegramTask =
    task.requirementType === "telegram_membership" && task.telegramTarget;
  const isManualSocialTask =
    task.requirementType === "manual_social_evidence" &&
    task.manualSocialTarget;
  const evidencePending =
    task.socialEvidence?.status === "pending";
  const evidenceApproved = task.socialEvidence?.status === 'approved';
  const action = requiredAction(task);

  const joinTelegram = () => {
    if (!task.telegramTarget) return;
    haptics.impact("light");
    recordEngagement("started", "task_link");
    setLinkError(null);
    if (!openTelegramLink(task.telegramTarget.joinUrl)) {
      setLinkError(
        "The Telegram community link is unavailable. Please try again later."
      );
      haptics.notification("error");
    }
  };
  const openSocialTarget = () => {
    if (!task.manualSocialTarget) return;
    recordEngagement("started", "task_link");
    setLinkError(null);
    // The destination is loaded from the server-owned task target table.
    // URL/provider validation belongs to admin-tasks, not this presentation layer.
    const destination = task.manualSocialTarget.targetUrl;
    try {
      if (task.manualSocialTarget.provider === 'telegram_bot') {
        if (!openTelegramLink(destination)) throw new Error();
      } else {
        const webApp = window.Telegram?.WebApp as { openLink?: (url: string) => void } | undefined;
        if (typeof webApp?.openLink === 'function') webApp.openLink(destination);
        else window.open(destination, '_blank', 'noopener,noreferrer');
      }
    } catch { setLinkError('This task link could not be opened. Contact an administrator; no task completion was recorded.'); }
  };
  const uploadEvidence = () => {
    if (!selectedEvidenceFile || submitSocialEvidence.isPending) return;
    haptics.impact("light");
    submitSocialEvidence.mutate(
      { taskId: task.id, file: selectedEvidenceFile },
      { onSuccess: () => setSelectedEvidenceFile(null) },
    );
  };

  return (
    <li ref={rowRef} id={`task-${task.id}`} className={`flex w-full min-w-0 scroll-mt-4 flex-col gap-3 overflow-hidden rounded-xl bg-surface px-4 py-4 ${selected ? 'ring-1 ring-gold/50' : ''}`}>
      <div className="grid min-w-0 grid-cols-1 gap-3 md:grid-cols-[minmax(0,1fr)_minmax(13rem,15rem)] md:items-start">
        <div className="flex min-w-0 flex-col gap-1 [overflow-wrap:anywhere]">
          <span className="text-sm font-medium leading-5 text-paper [overflow-wrap:anywhere]">{task.title}</span>
          {task.description && (
            <span className="text-xs leading-relaxed text-mist [overflow-wrap:anywhere]">{task.description}</span>
          )}
          <span className="text-xs leading-relaxed text-gold [overflow-wrap:anywhere]">{task.rewardLabel}</span>
        </div>
        <div className="flex w-full min-w-0 flex-col items-stretch gap-2 md:max-w-[15rem]">
          {isTelegramTask && !isCompleted && (
            <>
              <button
                type="button"
                onClick={joinTelegram}
                className="w-full min-w-0 whitespace-normal break-words rounded-full border border-paper/20 px-4 py-2 text-center text-xs font-semibold leading-snug text-paper transition-colors hover:border-gold/60 hover:text-gold"
              >
                Open Telegram
              </button>
              <button
                type="button"
                disabled={verifyTelegramTask.isPending}
                onClick={() => {
                  recordEngagement("started", "task_verify");
                  verifyTelegramTask.mutate(task.id);
                }}
                className="w-full min-w-0 whitespace-normal break-words rounded-full bg-violet px-4 py-2 text-center text-xs font-semibold leading-snug text-paper transition-transform duration-150 enabled:active:scale-95 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {verifyTelegramTask.isPending
                  ? "Verifying…"
                  : "Verify Membership"}
              </button>
            </>
          )}
          {isManualSocialTask && !isCompleted && (
            <>
              <button
                type="button"
                onClick={openSocialTarget}
                className="w-full min-w-0 whitespace-normal break-words rounded-full border border-paper/20 px-4 py-2 text-center text-xs font-semibold leading-snug text-paper transition-colors hover:border-gold/60 hover:text-gold"
              >
                {`Open ${MANUAL_TASK_PROVIDER_LABELS[task.manualSocialTarget?.provider ?? 'x']}`}
              </button>
              {evidencePending ? (
                <div role="status" className="rounded-xl border border-gold/25 bg-gold/10 px-3 py-3 text-left">
                  <p className="text-sm font-semibold text-gold">Submitted · Under review</p>
                  <p className="mt-1 text-xs leading-5 text-mist">Your screenshot was received. No need to upload it again. We’ll update this task after an administrator reviews it.</p>
                  {task.socialEvidence?.submittedAt && <time className="mt-1 block text-[11px] text-mist/80" dateTime={task.socialEvidence.submittedAt}>{new Date(task.socialEvidence.submittedAt).toLocaleString()}</time>}
                </div>
              ) : evidenceApproved ? (
                <div role="status" className="rounded-xl border border-success/25 bg-success/10 px-3 py-3 text-left">
                  <p className="text-sm font-semibold text-success">Evidence approved</p>
                  <p className="mt-1 text-xs leading-5 text-mist">{isCompleted ? 'Your task is complete. Claim your reward below.' : 'Approval recorded. Refresh status if the reward action has not appeared yet.'}</p>
                </div>
              ) : (
                <div className="w-full min-w-0 space-y-2">
                  <label className="block cursor-pointer rounded-xl border border-paper/15 bg-ink px-3 py-3 text-center text-xs font-semibold text-paper hover:border-violet/60">
                    {selectedEvidenceFile ? 'Choose a different screenshot' : task.socialEvidence?.status === 'rejected' ? 'Choose a new screenshot' : 'Choose screenshot'}
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="sr-only"
                      disabled={submitSocialEvidence.isPending}
                      onChange={event => {
                        setSelectedEvidenceFile(event.currentTarget.files?.[0] ?? null);
                        event.currentTarget.value = "";
                      }}
                    />
                  </label>
                  {selectedEvidenceFile && (
                    <div className="rounded-lg bg-ink px-3 py-2">
                      <p className="break-all text-xs font-medium text-paper">{selectedEvidenceFile.name}</p>
                      <p className="mt-1 text-[11px] text-mist">{(selectedEvidenceFile.size / 1024).toFixed(0)} KB · JPEG, PNG or WebP</p>
                    </div>
                  )}
                  <button
                    type="button"
                    disabled={!selectedEvidenceFile || submitSocialEvidence.isPending}
                    onClick={uploadEvidence}
                    className="w-full rounded-full bg-violet px-4 py-3 text-center text-xs font-semibold text-paper transition-transform enabled:active:scale-95 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {submitSocialEvidence.isPending ? 'Submitting screenshot…' : 'Submit screenshot'}
                  </button>
                  {task.socialEvidence?.status === 'rejected' && (
                    <p className="text-xs leading-5 text-danger">Previous submission needs changes. Read the reviewer’s feedback below before resubmitting.</p>
                  )}
                  {task.socialEvidence?.status === 'uploading' && (
                    <p className="text-xs leading-5 text-mist">A previous upload did not finish. Choose the screenshot again and submit.</p>
                  )}
                </div>
              )}
            </>
          )}
          {action && !isCompleted && (
            <button
              type="button"
              onClick={() => {
                haptics.impact("light");
                recordEngagement("started", "task_action");
                navigate(action.destination);
              }}
              className="w-full min-w-0 whitespace-normal break-words rounded-full border border-violet/60 px-4 py-2 text-center text-xs font-semibold leading-snug text-violet transition-transform duration-150 hover:border-gold/60 hover:text-gold active:scale-95"
            >
              {action.label}
            </button>
          )}
          {isClaimed ? (
            <span className="rounded-full bg-success/15 px-4 py-2 text-center text-xs font-semibold text-success">
              Reward claimed
            </span>
          ) : isCompleted ? (
            <button
              type="button"
              disabled={claimTask.isPending}
              onClick={() => claimTask.mutate(task.id)}
              className="w-full min-w-0 whitespace-normal break-words rounded-full bg-gold px-4 py-2 text-center text-xs font-semibold leading-snug text-ink transition-transform duration-150 enabled:hover:brightness-105 enabled:active:scale-95 disabled:cursor-wait disabled:opacity-60"
            >
              {claimTask.isPending ? "Claiming…" : "Claim reward"}
            </button>
          ) : isTelegramTask ? (
            <span className="block w-full min-w-0 whitespace-normal break-words rounded-full bg-paper/10 px-4 py-2 text-center text-xs font-semibold leading-snug text-mist">
              {task.telegramTarget?.joinUrl
                ? "Open the task link, then verify membership"
                : "Task link unavailable — contact an administrator"}
            </span>
          ) : isManualSocialTask ? (
            <span className="block w-full min-w-0 whitespace-normal break-words rounded-full bg-paper/10 px-4 py-2 text-center text-xs font-semibold leading-snug text-mist">
              {evidencePending ? "Submitted · under review" : evidenceApproved ? (isCompleted ? "Approved · ready to claim" : "Approved · syncing completion") : task.socialEvidence?.status === 'rejected' ? "Changes requested · resubmit evidence" : "Screenshot not submitted"}
            </span>
          ) : action ? (
            <span className="block w-full min-w-0 whitespace-normal break-words rounded-full bg-paper/10 px-4 py-2 text-center text-xs font-semibold leading-snug text-mist">
              {action.pendingLabel}
            </span>
          ) : null}
        </div>
      </div>

      {!isClaimed && (
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-ink">
          <div
            className="h-full rounded-full bg-violet transition-[width] duration-500 ease-out"
            style={{ width: `${percent}%` }}
          />
        </div>
      )}

      {action && !isCompleted && (
        <p className="text-xs leading-relaxed text-mist [overflow-wrap:anywhere]">
          This reward unlocks after PAXI records the required action securely.
        </p>
      )}
      {isTelegramTask && !isCompleted && !verifyTelegramTask.isPending && (
        <p className="text-xs leading-relaxed text-mist [overflow-wrap:anywhere]">
          Join the configured Telegram destination, return to PAXI, then verify
          your membership. Joining alone never completes or rewards the task.
        </p>
      )}

      {claimTask.isError && claimTask.variables === task.id && (
        <p className="break-words text-xs text-danger [overflow-wrap:anywhere]">{claimTask.error.message}</p>
      )}
      {verifyTelegramTask.isError &&
        verifyTelegramTask.variables === task.id && (
          <p className="break-words text-xs text-danger [overflow-wrap:anywhere]">
            {verifyTelegramTask.error.message}
          </p>
        )}
      {linkError && <p className="break-words text-xs text-danger [overflow-wrap:anywhere]">{linkError}</p>}
      {isManualSocialTask && task.manualSocialTarget?.instructions && (
        <p className="text-xs leading-relaxed text-mist [overflow-wrap:anywhere]">
          {task.manualSocialTarget.instructions}
        </p>
      )}
      {isManualSocialTask && task.socialEvidence?.status === 'rejected' && task.socialEvidence.reviewNote && (
        <div role="status" className="rounded-lg border border-danger/25 bg-danger/10 px-3 py-3">
          <p className="text-xs font-semibold text-danger">Reviewer feedback</p>
          <p className="mt-1 whitespace-pre-wrap break-words text-xs leading-5 text-paper">{task.socialEvidence.reviewNote}</p>
        </div>
      )}
      {isManualSocialTask && <p className="text-xs leading-5 text-mist [overflow-wrap:anywhere]">Manual review required. Complete the stated research, learning or feedback mission, then submit evidence. Opening a link does not complete this task. PAXI does not reward artificial likes, follows, subscriptions, shares, comments or views. Hide unrelated personal details; never share passwords, recovery phrases or payment details.</p>}
      <TaskTimeline task={task} defaultOpen={selected} />
      {submitSocialEvidence.isError &&
        submitSocialEvidence.variables?.taskId === task.id && (
          <p className="break-words text-xs text-danger [overflow-wrap:anywhere]">
            {submitSocialEvidence.error.message}
          </p>
        )}
    </li>
  );
}

function TaskList({ frequency }: { frequency: TaskFrequency }): JSX.Element {
  const {
    data: tasks,
    isLoading,
    isFetching,
    error,
    refetch,
  } = useTasksByFrequency(frequency);
  const [searchParams] = useSearchParams();
  const selectedId = searchParams.get('task');
  useEffect(() => {
    if (selectedId && tasks?.some(task => task.id === selectedId)) {
      document.getElementById(`task-${selectedId}`)?.scrollIntoView({ block: 'nearest' });
    }
  }, [selectedId, tasks]);

  if (isLoading) {
    return (
      <div className="w-full min-w-0 space-y-3">
        <SkeletonLoader count={4} variant="card" height="h-24" />
      </div>
    );
  }

  if (error) {
    return (
      <EmptyState
        title="Error loading tasks"
        description={error.message}
        icon="⚠️"
        action={{
          label: "Retry",
          onClick: () => {
            haptics.impact("light");
            void refetch();
          },
        }}
      />
    );
  }

  if (!tasks || tasks.length === 0) {
    return (
      <EmptyState
        title="No tasks available"
        description={
          frequency === "daily"
            ? "No daily tasks right now."
            : frequency === "weekly"
              ? "No weekly challenges right now."
              : "No verified community tasks right now."
        }
        icon="📋"
        action={{ label: 'Refresh status', onClick: () => { void refetch(); } }}
      />
    );
  }

  return (
    <div className="w-full min-w-0 space-y-3">
      <div className="flex min-w-0 items-center justify-between gap-3">
        <p role="status" className="text-xs text-mist">{isFetching ? 'Refreshing recorded status…' : 'Status from the latest loaded records.'}</p>
        <button type="button" disabled={isFetching} onClick={() => void refetch()} className="min-h-11 shrink-0 px-2 text-xs font-semibold text-gold disabled:opacity-60">Refresh status</button>
      </div>
      {selectedId && !tasks.some(task => task.id === selectedId) && <p role="status" className="text-xs text-mist">The linked task is no longer in this active list. Choose another task below.</p>}
      <ul className="flex w-full min-w-0 flex-col gap-3">
      {tasks.map(task => (
        <TaskRow key={task.id} task={task} />
      ))}
    </ul>
    </div>
  );
}

export function TasksPage(): JSX.Element {
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedTab = searchParams.get('frequency');
  const activeTab: TaskFrequency = requestedTab === 'weekly' || requestedTab === 'one_time' ? requestedTab : 'daily';

  return (
    <main className="flex h-full min-w-0 flex-col gap-6 overflow-y-auto bg-ink p-4 pb-10 sm:p-6">
      <header>
        <h1 className="font-display text-2xl font-semibold text-paper">
          Tasks & Challenges
        </h1>
        <p className="mt-1 text-sm text-mist">Complete tasks to earn rewards</p>
      </header>

      <div className="grid min-w-0 grid-cols-3 gap-1 rounded-2xl bg-surface p-1">
        {(
          [
            { value: "daily", label: "Daily Tasks" },
            { value: "weekly", label: "Weekly Challenges" },
            { value: "one_time", label: "Community" },
          ] as const
        ).map(tab => (
          <button
            key={tab.value}
            type="button"
            onClick={() => {
              if (activeTab !== tab.value) haptics.selection();
              setSearchParams({ frequency: tab.value });
            }}
            className={`flex min-h-11 min-w-0 items-center justify-center whitespace-normal break-words rounded-xl px-2 py-2 text-center text-xs font-medium leading-tight transition-colors duration-150 sm:text-sm ${
              activeTab === tab.value ? "bg-gold text-ink" : "text-mist"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <section className="w-full min-w-0">
        <TaskList frequency={activeTab} />
      </section>
    </main>
  );
}
