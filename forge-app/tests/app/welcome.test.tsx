/** Someone's first minutes with Forge: who they are, then straight into talking. */
import { beforeEach, describe, expect, it } from "vitest";
import { given, newPhone, openForge, saved, type App } from "../helpers/app";
import { breakStorage } from "../helpers/phone";

beforeEach(() => newPhone(new Date(2026, 11, 28, 9, 0)));

const chooseTwo = async (app: App) => {
  await app.tap("my health");
  await app.tap("my studies");
};

/** Answers every question, up to what Forge says about itself. */
async function introduce(app: App, protect = chooseTwo): Promise<void> {
  const tap = async (label: string) => {
    await app.tap(label);
    await app.wait(1200); // for the next screen to fade in
  };
  await app.waitFor("let's begin");
  await tap("let's begin");
  await tap("not now");
  await app.type("Ani");
  await tap("continue");
  await tap("student");
  await tap("interview ready");
  await tap("continue");
  await protect(app);
  await tap("continue");
  await tap("mentor");
  await app.waitFor("forge is the voice");
}

describe("the first minutes", () => {
  it("remembers everything they said, and starts talking", async () => {
    const app = await openForge();
    await introduce(app);
    await app.tap("continue");
    await app.waitFor("every day begins with");
    await app.tap("continue");
    await app.waitFor("good morning, ani.");
    await app.waitFor("how are you feeling today?");
    expect(app.open).toEqual(["Conversation"]);

    expect(saved.get("forge:user_name")).toBe("ani");
    expect(saved.get("forge:user_profile")).toEqual({ lifeSeason: "student" });
    expect(saved.get("forge:identity")).toEqual({ lifeDirections: [{ title: "interview ready" }] });
    expect(saved.get("forge:priorities")).toEqual(["health", "studies"]);
    expect(saved.get("forge:personality")).toBe("mentor");
    expect(saved.text("forge:onboarding_complete")).toBe("true");
  });

  it("protects time for something of their own, as one of the two", async () => {
    const app = await openForge();
    await introduce(app, async () => {
      await app.type("My guitar ");
      expect(app.buttons).toContain("my work");
      await app.tap("my health");
      expect(app.buttons).toEqual(["my health", "continue"]);
    });
    await app.tap("continue");
    await app.waitFor("every day begins with");
    await app.tap("continue");
    await app.waitFor("good morning, ani.");
    expect(saved.get("forge:priorities")).toEqual(["health", "my guitar"]);
  });

  it("isn't asked again the next time they open it", async () => {
    const app = await openForge();
    await introduce(app);
    await app.tap("continue");
    await app.waitFor("every day begins with");
    await app.tap("continue");
    await app.waitFor("good morning, ani.");
    await app.close();
    const again = await openForge();
    await again.waitFor("good morning, ani.");
    expect(again.open).toEqual(["Conversation"]);
  });

  it("moves on by itself for someone who just reads", async () => {
    const app = await openForge();
    await introduce(app);
    await app.waitFor("every day begins with");
    await app.waitFor("good morning, ani.");
    expect(app.open).toEqual(["Conversation"]);
  });

  it("begins once, however often they tap", async () => {
    const app = await openForge();
    await introduce(app);
    for (const page of ["forge is the voice", "every day begins with"]) {
      await app.waitFor(page);
      await app.tap("continue");
      await app.tap("continue");
    }
    await app.waitFor("good morning, ani.");
    expect(saved.history("forge:onboarding_complete")).toEqual([true]);
  });

  it("lets them in even when the phone can't save", async () => {
    const app = await openForge();
    await introduce(app);
    breakStorage();
    await app.tap("continue");
    await app.waitFor("every day begins with");
    await app.tap("continue");
    await app.waitFor("good morning, ani.");
    expect(app.open).toEqual(["Conversation"]);
  });

  it("asks the phone for nothing on the way in", async () => {
    const app = await openForge();
    await introduce(app);
    expect(given.asked).toEqual([]);
  });
});
