import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const projectRoot = existsSync(resolve(process.cwd(), "supabase"))
  ? process.cwd()
  : resolve(process.cwd(), "paxi-launch-v2");

const miningServiceSource = readFileSync(
  resolve(projectRoot, "client/src/features/mining/services/miningService.ts"),
  "utf8"
);
const miningPageSource = readFileSync(
  resolve(projectRoot, "client/src/features/mining/pages/MiningPage.tsx"),
  "utf8"
);

describe("mining production guards", () => {
  it("does not contain fabricated mining sessions, history, or tiers", () => {
    expect(miningServiceSource).not.toContain("mock-session");
    expect(miningServiceSource).not.toContain("mock-history");
    expect(miningServiceSource).not.toContain("dev-user");
    expect(miningServiceSource).not.toContain("VITE_APP_ENV");
  });

  it("routes the legacy mining entry to the live dashboard", () => {
    expect(miningPageSource).toContain("MiningDashboardPage as MiningPage");
    expect(miningPageSource).not.toContain("mockHistory");
    expect(miningPageSource).not.toContain("mockRewards");
    expect(miningPageSource).not.toContain("console.log");
  });
});
