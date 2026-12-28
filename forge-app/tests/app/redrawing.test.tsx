/** What is drawn again, and when: the React Compiler skips what it thinks hasn't changed. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { given, newPhone, openForge, someoneBack, type App } from "../helpers/app";
import { day } from "../helpers/day";

const drawn = vi.hoisted(() => ({ messages: 0 }));
vi.mock("../../src/components/conversation/MessageBubble", async (original) => {
  const real = await original<typeof import("../../src/components/conversation/MessageBubble")>();
  const Counted: typeof real.default = (props) => {
    drawn.messages++;
    return real.default(props);
  };
  return { ...real, default: Counted };
});

const plan = () => day(["College", "9:00 AM", "1:00 PM", { locked: true }], ["Gym", "6:00 PM", "7:00 PM"]);

beforeEach(() => newPhone(new Date(2026, 11, 28, 8)));
afterEach(() => vi.unstubAllEnvs());

describe("typing", () => {
  const opening = async (): Promise<App> => {
    someoneBack({ lifeDirection: "interview ready" });
    const app = await openForge();
    await app.waitFor("how are you feeling today?");
    await app.tap("good");
    await app.waitFor("walk me through today.");
    return app;
  };
  const talking = async (): Promise<App> => {
    someoneBack({ plan: plan() });
    const app = await openForge();
    await app.tap("talk to forge");
    await app.type("move gym to 7pm");
    await app.tap("send");
    await app.wait(1000);
    return app;
  };

  it.each([["the opening chat", opening], ["talk", talking]])("in %s redraws the box, not what was already said", async (_, chat) => {
    const app = await chat();
    const before = drawn.messages;
    expect(before).toBeGreaterThan(0);
    await app.type("g");
    await app.type("gy");
    expect(app.sees("gy")).toBe(true);
    expect(drawn.messages - before).toBe(0);
  });
});

it("keeps the developer panel's numbers going while it's open", async () => {
  vi.stubEnv("EXPO_PUBLIC_AI_DEV_PANEL", "true");
  given.mentor({ reply: "that's a full day.", day: "" });
  given.slowMentor(3000);
  someoneBack({ plan: plan() });
  const app = await openForge();
  const requests = () => app.lines()[app.lines().indexOf("Total requests") + 1];
  await app.tap("talk to forge");
  await app.type("how does today look?");
  await app.tap("send");
  await app.tap("close");
  await app.hold("good morning, ani.");
  expect(requests()).toBe("0");
  await app.wait(6000);
  expect(requests()).toBe("1");
});
