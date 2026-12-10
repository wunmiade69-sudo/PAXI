import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const projectRoot = existsSync(resolve(process.cwd(), "supabase"))
  ? process.cwd()
  : resolve(process.cwd(), "paxi-launch-v2");

const luckyDrawServiceSource = readFileSync(
  resolve(
    projectRoot,
    "client/src/features/lucky-draw/services/luckyDrawService.ts"
  ),
  "utf8"
);
const legacyTasksSource = readFileSync(
  resolve(projectRoot, "client/src/features/tasks/pages/TasksPageComplete.tsx"),
  "utf8"
);

describe("legacy production guards", () => {
  it("keeps Lucky Draw data server-backed only", () => {
    expect(luckyDrawServiceSource).not.toContain("getDemoEvent");
    expect(luckyDrawServiceSource).not.toContain("getDemoPrizes");
    expect(luckyDrawServiceSource).not.toContain("demo-event");
  });

  it("routes the legacy tasks entry to the live task page", () => {
    expect(legacyTasksSource).toContain("TasksPage as TasksPageComplete");
    expect(legacyTasksSource).not.toContain("mockTasks");
    expect(legacyTasksSource).not.toContain("Daily Login");
  });
});
