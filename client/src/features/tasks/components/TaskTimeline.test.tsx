import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { TaskWithProgress, SocialTaskEvidence } from '../types/task.types';
import { getTaskTimeline, TaskTimeline } from './TaskTimeline';

const base = { id: 'task-a', title: 'Synthetic task', requirementType: 'manual_social_evidence', progress: null, socialEvidence: null } as TaskWithProgress;
const evidence = (status: SocialTaskEvidence['status']) => ({ id: 'e', taskId: base.id, status, submittedAt: '2026-12-04T01:02:03Z', reviewNote: null });

describe('task journey from recorded snapshots only', () => {
  it('does not turn an available task into completion or claim', () => {
    expect(getTaskTimeline(base).map(step => step.recorded)).toEqual([true, false, false, false, false]);
  });
  it.each(['uploading', 'pending', 'approved', 'rejected'] as const)('distinguishes %s evidence without inventing a reward claim or review time', status => {
    const steps = getTaskTimeline({ ...base, socialEvidence: evidence(status) });
    expect(steps.at(-1)?.recorded).toBe(false); expect(steps.at(-2)?.recorded).toBe(false);
    expect(steps[2]?.timestamp).toBeUndefined();
    expect(steps[1]?.timestamp).toBe(status === 'uploading' ? null : '2026-12-04T01:02:03Z');
    expect(steps[2]?.recorded).toBe(status !== 'uploading');
  });
  it('records completion and claim separately, using their own timestamps', () => {
    const task = { ...base, progress: { completedAt: '2026-12-04T02:00:00Z', claimedAt: null } } as TaskWithProgress;
    expect(getTaskTimeline(task).at(-2)?.recorded).toBe(true); expect(getTaskTimeline(task).at(-1)?.recorded).toBe(false);
    task.progress!.claimedAt = '2026-12-04T03:00:00Z';
    expect(getTaskTimeline(task).at(-1)).toMatchObject({ recorded: true, timestamp: '2026-12-04T03:00:00Z' });
  });
  it('does not invent an evidence review for server-verified tasks', () => {
    expect(getTaskTimeline({ ...base, requirementType: 'telegram_membership' }).map(step => step.label)).toEqual(['Available', 'Completion recorded', 'Reward claimed']);
  });
  it('escapes feedback and labels supplied times UTC without rendering invalid dates', () => {
    const html = renderToStaticMarkup(<TaskTimeline defaultOpen task={{ ...base, socialEvidence: { ...evidence('rejected'), reviewNote: '<script>unsafe()</script>', submittedAt: 'not-a-date' } }} />);
    expect(html).toContain('open=""'); expect(html).toContain('&lt;script&gt;'); expect(html).not.toContain('<script>'); expect(html).not.toContain('Invalid Date');
    expect(html).toContain('not a full history');
    expect(renderToStaticMarkup(<TaskTimeline task={{ ...base, socialEvidence: evidence('pending') }} />)).toContain('2026-12-04 01:02:03 UTC');
  });
});
