import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { taskCodeForTitle } from "./taskDraft";

const projectRoot = existsSync(resolve(process.cwd(), "supabase"))
  ? process.cwd()
  : resolve(process.cwd(), "paxi-launch-v2");
const taskManagementSource = readFileSync(
  resolve(
    projectRoot,
    "client/src/features/admin/components/sections/TaskManagementSection.tsx"
  ),
  "utf8"
);

describe("taskCodeForTitle", () => {
  it("creates a valid stable code from a player-facing title", () => {
    expect(taskCodeForTitle("Join PAXI Community!")).toBe(
      "task_join_paxi_community"
    );
  });

  it("uses a safe fallback when the title has no code characters", () => {
    expect(taskCodeForTitle("---")).toBe("task_new");
  });

  it("keeps generated codes within the administrator API limit", () => {
    expect(taskCodeForTitle("A".repeat(120))).toHaveLength(61);
  });

  it("does not hardcode destination validation in the frontend save path", () => {
    expect(taskManagementSource).not.toContain("validateTaskDestination");
    expect(taskManagementSource).toContain("adminTaskService.upsertTask(draft)");
  });

  it("refreshes newly created payout pools and uses concise task-admin copy", () => {
    expect(taskManagementSource).toContain("Refresh pools");
    expect(taskManagementSource).toContain("pool.currency.toLowerCase()");
    expect(taskManagementSource).toContain("eligiblePools.length === 1");
    expect(taskManagementSource).toContain("No matching active pool");
    expect(taskManagementSource).toContain("Payout pool");
    expect(taskManagementSource).not.toContain("audit-logged");
    expect(taskManagementSource).not.toContain("Canonical target link");
  });
});
