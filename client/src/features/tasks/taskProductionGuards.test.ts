import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const projectRoot = existsSync(resolve(process.cwd(), "supabase"))
  ? process.cwd()
  : resolve(process.cwd(), "paxi-launch-v2");
const tasksPage = readFileSync(
  resolve(projectRoot, "client/src/features/tasks/pages/TasksPage.tsx"),
  "utf8"
);
const claimMigration = readFileSync(
  resolve(
    projectRoot,
    "supabase/migrations/20261003000000_fix_task_xp_double_credit.sql"
  ),
  "utf8"
);

describe("production task guards", () => {
  it("keeps Telegram task actions explicit and never presents Join as a claim", () => {
    expect(tasksPage).toContain("Join Telegram");
    expect(tasksPage).toContain("Verify Membership");
    expect(tasksPage).toContain("Reward claimed");
    expect(tasksPage).not.toContain("Join & verify");
  });

  it("uses grant_reward as the sole task reward path", () => {
    expect(claimMigration).toContain("perform public.grant_reward(");
    expect(claimMigration).not.toContain("v_task.xp_amount");
    expect(claimMigration).not.toContain("perform public.credit_xp(");
  });
});
