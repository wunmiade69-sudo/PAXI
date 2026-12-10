import type { TaskWithProgress } from '../types/task.types';

export interface TaskTimelineStep {
  label: string;
  detail: string;
  recorded: boolean;
  timestamp?: string | null;
}

/** A current-record journey, not a reconstructed audit history of earlier attempts. */
export function getTaskTimeline(task: TaskWithProgress): TaskTimelineStep[] {
  const evidence = task.socialEvidence;
  const steps: TaskTimelineStep[] = [{ label: 'Available', detail: 'Listed in the active task catalogue.', recorded: true }];
  if (task.requirementType === 'manual_social_evidence') {
    const submitted = Boolean(evidence && evidence.status !== 'uploading');
    steps.push({
      label: evidence?.status === 'uploading' ? 'Upload prepared' : 'Evidence submitted',
      detail: evidence?.status === 'uploading' ? 'Not yet queued for review. Finish or retry the upload.' : submitted ? 'Latest submitted attempt recorded.' : 'Follow the instructions and send evidence.',
      recorded: Boolean(evidence), timestamp: submitted ? evidence?.submittedAt : null,
    });
    steps.push({
      label: evidence?.status === 'approved' ? 'Evidence approved' : evidence?.status === 'rejected' ? 'Changes requested' : 'Under review',
      detail: evidence?.status === 'approved' ? 'Approval alone is not a reward claim.' : evidence?.status === 'rejected' ? 'Read the feedback before resubmitting.' : evidence?.status === 'pending' ? 'Awaiting an administrator’s decision.' : 'Review starts after submission.',
      recorded: Boolean(evidence && ['pending', 'approved', 'rejected'].includes(evidence.status)),
    });
  }
  steps.push({
    label: 'Completion recorded', detail: task.progress?.completedAt ? 'PAXI recorded the required action. Claim checks still apply.' : 'Waiting for server-confirmed completion.',
    recorded: Boolean(task.progress?.completedAt), timestamp: task.progress?.completedAt,
  });
  steps.push({
    label: 'Reward claimed', detail: task.progress?.claimedAt ? 'Claim recorded by PAXI.' : 'Not yet recorded as claimed.',
    recorded: Boolean(task.progress?.claimedAt), timestamp: task.progress?.claimedAt,
  });
  return steps;
}

function RecordedTime({ value }: { value?: string | null }) {
  if (!value || !Number.isFinite(Date.parse(value))) return null;
  const date = new Date(value);
  return <time dateTime={date.toISOString()} className="mt-1 block text-xs text-mist [overflow-wrap:anywhere]">{date.toISOString().replace('T', ' ').replace('.000Z', ' UTC').replace('Z', ' UTC')}</time>;
}

export function TaskTimeline({ task, defaultOpen = false }: { task: TaskWithProgress; defaultOpen?: boolean }) {
  return (
    <details open={defaultOpen || undefined} className="w-full min-w-0 overflow-hidden rounded-lg border border-paper/10 px-3 py-2">
      <summary className="min-h-8 cursor-pointer whitespace-normal break-words py-1 text-xs font-semibold leading-5 text-paper">Task activity &amp; status</summary>
      <p className="mt-2 text-xs leading-5 text-mist [overflow-wrap:anywhere]">Latest progress snapshot and evidence attempt only, not a full history. Review timestamps are not supplied.</p>
      <ol aria-label={`Status timeline for ${task.title}`} className="mt-3 min-w-0 space-y-3 border-l border-paper/15 pl-4">
        {getTaskTimeline(task).map(step => (
          <li key={step.label} className="relative min-w-0 text-xs [overflow-wrap:anywhere]">
            <span aria-hidden="true" className={`absolute -left-[21px] top-1 h-2 w-2 rounded-full ${step.recorded ? 'bg-gold' : 'border border-mist bg-surface'}`} />
            <p className={`[overflow-wrap:anywhere] ${step.recorded ? 'font-medium text-paper' : 'text-mist'}`}>{step.label} <span className="font-normal text-mist">({step.recorded ? 'recorded' : 'not recorded'})</span></p>
            <p className="mt-0.5 leading-5 text-mist [overflow-wrap:anywhere]">{step.detail}</p>
            <RecordedTime value={step.timestamp} />
          </li>
        ))}
      </ol>
      {task.socialEvidence?.reviewNote && ['approved', 'rejected'].includes(task.socialEvidence.status) && (
        <p className="mt-3 whitespace-pre-wrap break-words border-t border-paper/10 pt-3 text-xs leading-5 text-paper [overflow-wrap:anywhere]">Review feedback: {task.socialEvidence.reviewNote}</p>
      )}
    </details>
  );
}
