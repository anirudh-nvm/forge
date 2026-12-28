import { describe, it, expect } from "vitest";
import { calculateTrustChange, updateTrustScore } from "../src/engine/TrustEngine";
import type { TrustScore } from "../src/types/todayPlan";

function makeScore(current: number): TrustScore {
  return { current, history: [] };
}

describe("TrustEngine", () => {
  describe("calculateTrustChange", () => {
    it("completed protected +6", () => {
      expect(calculateTrustChange("completed", true)).toBe(6);
    });

    it("completed unprotected +3", () => {
      expect(calculateTrustChange("completed", false)).toBe(3);
    });

    it("mostlyCompleted protected +2", () => {
      expect(calculateTrustChange("mostlyCompleted", true)).toBe(2);
    });

    it("mostlyCompleted unprotected +1", () => {
      expect(calculateTrustChange("mostlyCompleted", false)).toBe(1);
    });

    it("notCompleted protected -2", () => {
      expect(calculateTrustChange("notCompleted", true)).toBe(-2);
    });

    it("notCompleted unprotected -1", () => {
      expect(calculateTrustChange("notCompleted", false)).toBe(-1);
    });

    it("skipped protected -4", () => {
      expect(calculateTrustChange("skipped", true)).toBe(-4);
    });

    it("skipped unprotected -2", () => {
      expect(calculateTrustChange("skipped", false)).toBe(-2);
    });
  });

  describe("updateTrustScore", () => {
    it("adds trust change to current score", () => {
      const result = updateTrustScore(makeScore(50), "s1", "completed", true);
      expect(result.current).toBe(56);
    });

    it("appends to history", () => {
      const result = updateTrustScore(makeScore(50), "s1", "completed", true);
      expect(result.history).toHaveLength(1);
      expect(result.history[0].sessionId).toBe("s1");
      expect(result.history[0].trustChange).toBe(6);
    });

    it("clamps to 0", () => {
      const result = updateTrustScore(makeScore(2), "s1", "skipped", true);
      expect(result.current).toBe(0);
    });

    it("clamps to 100", () => {
      const result = updateTrustScore(makeScore(98), "s1", "completed", true);
      expect(result.current).toBe(100);
    });

    it("preserves existing history", () => {
      const score: TrustScore = { current: 50,
        history: [{ sessionId: "old", outcome: "completed", isProtected: true, trustChange: 6, timestamp: new Date() }],
      };
      const result = updateTrustScore(score, "s2", "completed", false);
      expect(result.history).toHaveLength(2);
      expect(result.history[0].sessionId).toBe("old");
    });
  });
});
