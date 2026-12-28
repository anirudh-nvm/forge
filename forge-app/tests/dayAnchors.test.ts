import { describe, it, expect } from "vitest";
import { detectAnchorType } from "../src/day/DayAnchorEngine";

describe("DayAnchorEngine", () => {
  describe("detectAnchorType", () => {
    it("detects known anchor titles", () => {
      expect(detectAnchorType("Dinner")).toBe("dinner");
      expect(detectAnchorType("wake up")).toBe("wake");
      expect(detectAnchorType("Bedtime")).toBe("bedtime");
      expect(detectAnchorType("sleep")).toBe("bedtime");
      expect(detectAnchorType("lunch")).toBe("lunch");
      expect(detectAnchorType("breakfast")).toBe("breakfast");
    });

    it("returns null for non-anchor titles", () => {
      expect(detectAnchorType("College")).toBeNull();
      expect(detectAnchorType("Gym")).toBeNull();
      expect(detectAnchorType("")).toBeNull();
    });
  });
});
