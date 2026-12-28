import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

describe("the trust score stays internal", () => {
  // accountability-engine.md: "This value is never shown directly."
  const screens = ["src/screens/SessionScreen.tsx", "src/screens/TodayScreen.tsx"].map((f) => readFileSync(f, "utf8"));

  it("is not rendered on the session or today screens", () => {
    for (const src of screens) {
      expect(src).not.toMatch(/getTrustMessage|TrustEvolution|trustScore\.current/);
    }
  });
});
