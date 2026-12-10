import type { ManualTaskProvider } from '@/features/tasks/types/task.types';

export function taskCodeForTitle(title: string): string {
  const slug = title
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 56);
  return `task_${slug || "new"}`.slice(0, 64);
}
