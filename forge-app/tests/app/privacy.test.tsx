/** Where what they say goes: told before it happens, and theirs to stop. */
import { beforeEach, describe, expect, it } from "vitest";
import { given, newPhone, openForge, saved, someoneBack } from "../helpers/app";
import { day } from "../helpers/day";

const POLICY = "https://forgeforu.pages.dev/privacy";
const evening = day(["Gym", "6:00 PM", "7:00 PM", { completed: true, outcome: "completed" }]);

beforeEach(async () => {
  await newPhone(new Date(2026, 11, 28, 21));
  someoneBack({ plan: evening });
});

describe("talking with the AI", () => {
  it("starts only after they've read where their words go", async () => {
    const app = await openForge();
    await app.tap("invite code");
    const told = app.lines().find((line) => line.includes("google's gemini")) ?? "";
    expect(told).toContain("forge's server keeps none of it");
    expect(told).toContain("18 or over");
    await app.tap(told);
    expect(given.pages).toEqual([POLICY]);
  });

  it("stops when they say so, and forge still works", async () => {
    given.mentor("a good day.");
    const app = await openForge();
    await app.tap("what forge knows");
    await app.tap("stop using gemini");
    expect(app.lines()).toEqual(["stop using gemini?", "forge will still plan your days. to talk with it again, add your invite code.", "cancel", "stop"]);
    await app.tap("stop");
    await app.wait(100);
    expect(saved.text("forge:invite_code")).toBeNull();
    expect(app.buttons).not.toContain("stop using gemini");

    await app.back();
    expect(app.buttons).toContain("invite code");
    await app.tap("reflect on today");
    await app.wait(3000);
    expect(app.open).toEqual(["Today", "Reflection"]);
    expect(given.questions).toEqual([]);
  });

  it("isn't there to stop without a code, and the policy always is", async () => {
    const app = await openForge();
    await app.tap("what forge knows");
    expect(app.buttons).not.toContain("stop using gemini");
    await app.tap("privacy policy");
    expect(given.pages).toEqual([POLICY]);
  });
});
