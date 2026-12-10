import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const projectRoot = existsSync(resolve(process.cwd(), "supabase"))
  ? process.cwd()
  : resolve(process.cwd(), "paxi-launch-v2");

const legacyPageSource = readFileSync(
  resolve(
    projectRoot,
    "client/src/features/notifications/pages/NotificationsPageV2.tsx"
  ),
  "utf8"
);
const livePageSource = readFileSync(
  resolve(
    projectRoot,
    "client/src/features/notifications/pages/NotificationsPage.tsx"
  ),
  "utf8"
);

describe("notifications production guards", () => {
  it("routes the legacy notification entry to the live page", () => {
    expect(legacyPageSource).toContain(
      "NotificationsPage as NotificationsPageV2"
    );
    expect(legacyPageSource).not.toContain("mockNotifications");
    expect(legacyPageSource).not.toContain("Mining Reward");
  });

  it("keeps the active page connected to the backend-backed list", () => {
    expect(livePageSource).toContain("<NotificationList />");
  });
});
