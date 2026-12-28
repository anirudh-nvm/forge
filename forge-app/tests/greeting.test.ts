import { describe, expect, it } from "vitest";
import { getPersonalizedGreeting } from "../src/utils/greeting";

describe("greeting", () => {
  it.each([[9, "good morning, ani."], [11, "good morning, ani."], [12, "good afternoon, ani."], [16, "good afternoon, ani."], [17, "good evening, ani."], [23, "good evening, ani."], [1, "good evening, ani."], [4, "good morning, ani."]])(
    "at %i o'clock says %s",
    (hour, said) => expect(getPersonalizedGreeting("ani", new Date(2026, 11, 28, hour, 59))).toBe(said)
  );

  it.each([["    "], [null], [undefined]])("needs no name (%j)", (name) => {
    expect(getPersonalizedGreeting(name, new Date(2026, 11, 28, 9))).toBe("good morning.");
  });
});
