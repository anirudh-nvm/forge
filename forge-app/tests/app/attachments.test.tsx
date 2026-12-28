/** Showing Forge a photo or talking to it, and getting it back when that didn't work. */
import { beforeEach, describe, expect, it } from "vitest";
import { given, newPhone, openForge, someoneBack, type App } from "../helpers/app";
import { day } from "../helpers/day";

const PREVIEW = "this goes to google's gemini so forge can see it.";
const RECORDING = "file:///voice.m4a";

beforeEach(() => newPhone(new Date(2026, 11, 28, 8)));

async function talk(): Promise<App> {
  someoneBack({ plan: day(["Gym", "6:00 PM", "7:00 PM"]) });
  const app = await openForge();
  await app.tap("talk to forge");
  return app;
}
async function show(app: App, words: string): Promise<void> {
  await app.tap("add a photo or video");
  await app.tap("choose from library");
  expect(app.sees(PREVIEW)).toBe(true);
  await app.type(words);
  await app.tap("send");
}
async function speak(app: App): Promise<void> {
  await app.tap("record a voice note");
  await app.tap("send voice note");
}

describe("a photo", () => {
  it("goes along with what they typed", async () => {
    given.mentor({ reply: "that's a packed timetable.", day: "" });
    const app = await talk();
    await show(app, "my new timetable");
    await app.waitFor("that's a packed timetable.");
    expect(app.sees(PREVIEW)).toBe(false);
    expect(given.questions).toHaveLength(1);
    expect(given.questions[0]).toContain("my new timetable");
    expect(given.questions[0]).toContain("aGVsbG8=");
  });

  it.each([
    ["is too big", () => given.files(20 * 1024 * 1024), "that's too big for me to take in. try something under 30 seconds."],
    ["can't be opened", () => given.brokenFiles(), "i couldn't open that. try again?"],
  ])("comes back with the words when it %s, and nothing is sent", async (_, broken, reason) => {
    given.mentor();
    broken();
    const app = await talk();
    await show(app, "my new timetable");
    await app.waitFor(reason);
    expect(app.sees(PREVIEW)).toBe(true);
    expect(app.count("my new timetable")).toBe(1);
    expect(app.buttons).toContain("send");
    expect(given.questions).toEqual([]);
  });
});

describe("a voice note", () => {
  it("becomes their words, and the recording is deleted", async () => {
    given.mentor({ heard: "i'm skipping gym today", reply: "alright, rest up.", day: "" });
    const app = await talk();
    await speak(app);
    await app.waitFor("alright, rest up.");
    expect(app.sees("i'm skipping gym today")).toBe(true);
    expect(given.deletedFiles).toEqual([RECORDING]);
  });

  it("needn't be said twice when it didn't get through", async () => {
    given.mentor();
    const app = await talk();
    await speak(app);
    await app.waitFor("your voice note is still here.");
    await app.waitFor("i couldn't take that in just now. it's still here, so try again in a moment, or type it.");
    expect(given.deletedFiles).toEqual([]);

    given.mentor({ heard: "i'm skipping gym today", reply: "alright, rest up.", day: "" });
    await app.tap("send again");
    await app.waitFor("alright, rest up.");
    expect(app.sees("your voice note is still here.")).toBe(false);
    expect(given.deletedFiles).toEqual([RECORDING]);
  });

  it("is gone when they discard it", async () => {
    given.mentor();
    const app = await talk();
    await app.tap("record a voice note");
    await app.tap("discard recording");
    expect(app.buttons).toContain("record a voice note");
    expect(given.deletedFiles).toEqual([RECORDING]);
    expect(given.questions).toEqual([]);
  });
});
