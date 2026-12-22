import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

import { protectedNames } from "../src/day/Protecting";
import type { Commitment } from "../src/types/commitment";

function c(title: string, start: string, extra: Partial<Commitment> = {}): Commitment {
  return { id: `${title}-${start}`, title, startTime: start, endTime: start, completed: false, locked: false, priority: "medium", ...extra };
}

describe("today we're protecting", () => {
  it("names each promise once, in time order, in the user's words", () => {
    expect(
      protectedNames([
        c("Gym", "6:00 PM"),
        c("College", "9:00 AM", { locked: true }),
        c("DSA Practice (session 1/2)", "2:00 PM", { label: "Dsa graphs (session 1/2)" }),
        c("Lunch", "1:00 PM"),
        c("DSA Practice (session 2/2)", "4:00 PM", { label: "Dsa graphs (session 2/2)" }),
        c("Call Parents", "8:00 PM", { label: "Call mom" }),
      ])
    ).toEqual(["college", "dsa graphs", "gym", "call mom"]);
  });

  it("is empty for an empty day", () => {
    expect(protectedNames([])).toEqual([]);
  });

  it("leaves out what was let go, but keeps what was done", () => {
    const at = { startTime: "6:00 PM", endTime: "7:00 PM", locked: false, priority: "medium" as const };
    expect(
      protectedNames([
        { ...at, id: "a", title: "Gym", completed: true, outcome: "skipped" },
        { ...at, id: "b", title: "DSA", completed: true, outcome: "completed" },
        { ...at, id: "c", title: "Reading", completed: false },
      ])
    ).toEqual(["dsa", "reading"]);
  });
});

describe("the trust score stays internal", () => {
  // accountability-engine.md: "This value is never shown directly."
  const screens = ["src/screens/SessionScreen.tsx", "src/screens/TodayScreen.tsx"].map((f) => readFileSync(f, "utf8"));

  it("is not rendered on the session or today screens", () => {
    for (const src of screens) {
      expect(src).not.toMatch(/getTrustMessage|TrustEvolution|trustScore\.current/);
    }
  });
});
