import { describe, expect, it } from "vitest";
import { readMonetagCallback } from "../../../../shared/monetagPostback";

describe("readMonetagCallback", () => {
  it("reads Monetag canonical postback parameters", () => {
    const result = readMonetagCallback(
      new URL(
        "https://example.test/postback?ymid=6f8f6f8f-1111-4111-8111-111111111111&zone_id=11102556&event_type=impression&reward_event_type=valued"
      )
    );

    expect(result).toEqual({
      trackingId: "6f8f6f8f-1111-4111-8111-111111111111",
      zoneId: "11102556",
      eventType: "impression",
      rewardEventType: "valued",
    });
  });

  it("accepts Monetag compact aliases used in its configuration example", () => {
    const result = readMonetagCallback(
      new URL(
        "https://example.test/postback?ymid=6f8f6f8f-1111-4111-8111-111111111111&zone=11102556&event=impression&value=valued&source=paxi_watch_ad_100_points"
      )
    );

    expect(result.zoneId).toBe("11102556");
    expect(result.eventType).toBe("impression");
    expect(result.rewardEventType).toBe("valued");
  });

  it("does not invent missing callback values", () => {
    const result = readMonetagCallback(
      new URL("https://example.test/postback?ymid=test")
    );

    expect(result.zoneId).toBeNull();
    expect(result.eventType).toBe("");
    expect(result.rewardEventType).toBe("");
  });
});
