import { isAbout } from "../src/brain/PriorityKeywords";
import { describe, it, expect } from "vitest";

import {
  DIRECTION_SUGGESTIONS,
  areasFor,
  directionFor,
  keptToward,
  normalizeDirection,
} from "../src/identity/IdentityLink";
import type { Commitment } from "../src/types/commitment";

function c(title: string, extra: Partial<Commitment> = {}): Commitment {
  return { id: title, title, startTime: "6:00 PM", endTime: "7:00 PM", completed: false, locked: false, priority: "medium", ...extra };
}

describe("who the user is becoming, in their words", () => {
  it("keeps the words and drops the framing", () => {
    expect(normalizeDirection("I want to become interview ready.")).toBe("interview ready");
    expect(normalizeDirection("Become healthier")).toBe("healthier");
    expect(normalizeDirection("someone who ships")).toBe("someone who ships");
    expect(normalizeDirection("a person who keeps promises")).toBe("a person who keeps promises");
    expect(normalizeDirection("   ")).toBe("");
  });

  it("suggests starting points for every life season", () => {
    for (const list of Object.values(DIRECTION_SUGGESTIONS)) expect(list.length).toBeGreaterThan(1);
  });
});

describe("linking commitments to the direction", () => {
  it("covers the user's priorities plus what the direction names", () => {
    expect(areasFor("interview ready", ["health"]).sort()).toEqual(["building", "health", "studies", "work"]);
    expect(areasFor("healthier", [])).toEqual(["health"]);
    expect(areasFor(null, ["studies"])).toEqual(["studies"]);
  });

  it("links activities that serve it and leaves the rest alone", () => {
    const areas = areasFor("interview ready", []);
    for (const t of ["DSA Practice", "Study", "Mock Test", "Coding", "Project"]) {
      expect(isAbout(c(t), areas), t).toBe(true);
    }
    for (const t of ["Movie", "Lunch", "Call Parents", "Gaming"]) {
      expect(isAbout(c(t), areas), t).toBe(false);
    }
  });

  it("uses the user's own words too", () => {
    expect(isAbout(c("Call", { label: "Call mom" }), areasFor("present for my family", []))).toBe(true);
  });

  it("answers why, or stays silent", () => {
    expect(directionFor(c("DSA Practice"), "interview ready", [])).toBe("becoming interview ready");
    expect(directionFor(c("Movie"), "interview ready", [])).toBeNull();
    expect(directionFor(c("DSA Practice"), null, ["studies"])).toBeNull();
  });
});

describe("evidence at the end of the day", () => {
  const day = [
    c("DSA Practice", { completed: true, outcome: "completed" }),
    c("Mock Test", { completed: true, outcome: "notCompleted" }),
    c("Study", { completed: true, outcome: "mostlyCompleted" }),
    c("College", { locked: true, completed: true }),
    c("Movie", { completed: true, outcome: "completed" }),
  ];

  const said = (...commitments: Commitment[]) => keptToward({ commitments }, "interview ready", []);
  const kept = (title: string) => c(title, { completed: true, outcome: "completed" });

  it("says how many of the kept promises were toward it", () => {
    expect(said(...day)).toBe("2 of them were toward becoming interview ready.");
    expect(said(kept("Study"), kept("Movie"))).toBe("one of them was toward becoming interview ready.");
    expect(said(kept("Study"))).toBe("it was toward becoming interview ready.");
    expect(said(kept("Study"), kept("Coding"))).toBe("both were toward becoming interview ready.");
    expect(said(kept("Study"), kept("Coding"), kept("Mock Test"))).toBe("all of them were toward becoming interview ready.");
  });

  it("says nothing without a direction, or when nothing toward it was kept", () => {
    expect(keptToward({ commitments: day }, null, [])).toBeNull();
    expect(said(kept("Movie"))).toBeNull();
    expect(said(c("Study"), c("Coding", { completed: true, outcome: "notCompleted" }))).toBeNull();
    expect(said(c("College", { locked: true, completed: true }))).toBeNull();
  });
});
