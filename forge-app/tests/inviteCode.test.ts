import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const stored = vi.hoisted(() => new Map<string, string>());
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: async (k: string) => stored.get(k) ?? null,
    setItem: async (k: string, v: string) => void stored.set(k, v),
    removeItem: async (k: string) => void stored.delete(k),
    multiRemove: async (ks: string[]) => ks.forEach((k) => stored.delete(k)),
    getAllKeys: async () => [...stored.keys()],
  },
}));

import { classifyError } from "../src/ai/GracefulFailure";
import { createInviteCode, type InviteCode } from "../src/ai/InviteCode";
import { GeminiProvider } from "../src/ai/providers/GeminiProvider";
import { jsonWithRetry } from "../src/ai/RetryEngine";
import { createForgeAI } from "../src/ai/services";
import { DailyLimitError, InviteCodeError } from "../src/ai/types/AIResponse";
import { afterNoAnswer } from "../src/mentor/NoAnswer";
import { StorageEngine } from "../src/storage/StorageEngine";

const SERVER = "https://forge.test";
const CODE = "forge-7kqm-2xvd";
const json = (body: object, status = 200) => new Response(JSON.stringify(body), { status });
const says = (text: string) => json({ candidates: [{ content: { parts: [{ text }] } }], modelVersion: "gemini-x" });
const hello = { messages: [{ role: "user" as const, content: "hi" }] };

function serve(...answers: (() => Response | Promise<Response>)[]) {
  const mock = vi.fn(async (_url: string, _init?: RequestInit) => answers[Math.min(mock.mock.calls.length, answers.length) - 1]());
  vi.stubGlobal("fetch", mock);
  return mock;
}
const down = () => Promise.reject(new TypeError("Network request failed"));
const asked = (mock: ReturnType<typeof serve>) => mock.mock.calls.map(([url]) => url.replace(SERVER, ""));
async function ready(code: string | null = CODE): Promise<InviteCode> {
  if (code) await StorageEngine.saveInviteCode(code);
  const invite = createInviteCode(SERVER);
  await invite.load();
  return invite;
}

beforeEach(() => stored.clear());
afterEach(() => vi.unstubAllGlobals());

describe("adding a code", () => {
  it("keeps one the server knows", async () => {
    const mock = serve(() => json({ ok: true }));
    const invite = await ready(null);
    const heard = vi.fn();
    invite.subscribe(heard);
    expect(invite.status()).toBe("none");
    expect(await invite.try(" FORGE 7KQM–2xvd ")).toBe("ok");
    expect([invite.status(), invite.current(), await StorageEngine.loadInviteCode()]).toEqual(["on", CODE, CODE]);
    expect(heard).toHaveBeenCalledTimes(1);
    expect(asked(mock)).toEqual(["/v1/code"]);
    expect(mock.mock.calls[0][1]?.headers).toEqual({ "x-forge-code": CODE });
  });
  it("keeps nothing it doesn't know, or can't check", async () => {
    const invite = await ready(null);
    serve(() => json({ error: "bad_code" }, 401));
    expect(await invite.try(CODE)).toBe("unknown");
    for (const trouble of [down, () => json({ error: "unavailable" }, 503), () => new Response("<html>sign in to wifi</html>")]) {
      serve(trouble);
      expect(await invite.try(CODE)).toBe("unreachable");
    }
    expect([invite.status(), await StorageEngine.loadInviteCode()]).toEqual(["none", null]);
  });
  it("doesn't ask about something that can't be a code", async () => {
    const mock = serve(() => json({ ok: true }));
    const invite = await ready(null);
    for (const typed of ["", "hello", "forge-7kqm", "फोर्ज"]) expect(await invite.try(typed)).toBe("unknown");
    expect(mock).not.toHaveBeenCalled();
  });
  it("has nowhere to ask without a server", async () => {
    const mock = serve(() => json({ ok: true }));
    expect(await createInviteCode(undefined).try(CODE)).toBe("unreachable");
    expect(mock).not.toHaveBeenCalled();
  });
  it("outlives a reset", async () => {
    await StorageEngine.saveInviteCode(CODE);
    await StorageEngine.clearAll();
    expect(await StorageEngine.loadInviteCode()).toBe(CODE);
  });
});

describe("checking it again when the app opens", () => {
  it("notices one switched off, and one switched back on", async () => {
    const invite = await ready();
    serve(() => json({ error: "bad_code" }, 401));
    await invite.recheck();
    expect([invite.status(), invite.current(), await StorageEngine.loadInviteCode()]).toEqual(["off", null, CODE]);
    serve(() => json({ ok: true }));
    await invite.recheck();
    expect([invite.status(), invite.current()]).toEqual(["on", CODE]);
  });
  it("changes nothing without a connection, and asks nothing without a code", async () => {
    const invite = await ready();
    serve(down);
    await invite.recheck();
    expect(invite.status()).toBe("on");
    stored.clear();
    const none = await ready(null);
    const mock = serve(() => json({ ok: true }));
    await none.recheck();
    expect(mock).not.toHaveBeenCalled();
  });
  it("doesn't let an old answer switch off a new code", async () => {
    const invite = await ready();
    serve(() => json({ ok: true }));
    await invite.try("forge-2222-3333");
    invite.turnedOff(CODE);
    expect(invite.current()).toBe("forge-2222-3333");
  });
});

describe("asking through the server", () => {
  it("sends the code and never a key, quicker one first when someone is waiting", async () => {
    const mock = serve(() => json({}, 503), () => says("hey"));
    const provider = new GeminiProvider({ serverUrl: SERVER, invite: await ready() });
    expect(await provider.chat({ ...hello, fast: true })).toMatchObject({ content: "hey", model: "gemini-x" });
    expect(asked(mock)).toEqual(["/v1/ask/fast", "/v1/ask/main"]);
    expect(mock.mock.calls[0][1]?.headers).toEqual({ "Content-Type": "application/json", "x-forge-code": CODE });
    const other = serve(() => json({}, 429), () => says("hey"));
    await provider.chat(hello);
    expect(asked(other)).toEqual(["/v1/ask/main", "/v1/ask/fast"]);
  });
  it("stops at our daily limit, without trying again", async () => {
    const mock = serve(() => json({ error: "daily_limit" }, 429));
    const provider = new GeminiProvider({ serverUrl: SERVER, invite: await ready() });
    const error = await jsonWithRetry(provider, { ...hello, fast: true }).catch((e) => e);
    expect(error).toBeInstanceOf(DailyLimitError);
    expect(classifyError(error)).toBe("daily_limit");
    expect(mock).toHaveBeenCalledTimes(1);
  });
  it("stops when the code is switched off, and says so without asking next time", async () => {
    const mock = serve(() => json({ error: "bad_code" }, 401));
    const invite = await ready();
    const provider = new GeminiProvider({ serverUrl: SERVER, invite });
    for (let i = 0; i < 2; i++) {
      const error = await jsonWithRetry(provider, hello).catch((e) => e);
      expect(error).toBeInstanceOf(InviteCodeError);
      expect(classifyError(error)).toBe("code_off");
    }
    expect(mock).toHaveBeenCalledTimes(1);
    expect([invite.status(), provider.isConfigured(), await StorageEngine.loadInviteCode()]).toEqual(["off", false, CODE]);
  });
  it("can use a code added after the app opened", async () => {
    const invite = await ready(null);
    const provider = new GeminiProvider({ serverUrl: SERVER, invite });
    expect(provider.isConfigured()).toBe(false);
    serve(() => json({ ok: true }));
    await invite.try(CODE);
    expect(provider.isConfigured()).toBe(true);
  });
  it("starts without a code", () => expect(createForgeAI().client.isConfigured()).toBe(false));
});

describe("what forge says when it can't answer", () => {
  const OFF = "your invite code has stopped working, so i'm keeping it simple for now.";
  const LIMIT = "we've talked a lot today. i'll keep it simple until tomorrow.";
  const words = { said: false, typed: "add gym at 6", earlier: [], attached: false };
  it("says why once, and still uses the words", () => {
    expect(afterNoAnswer("code_off", words)).toEqual({ giveBack: false, say: OFF });
    expect(afterNoAnswer("daily_limit", words)).toEqual({ giveBack: false, say: LIMIT });
    expect(afterNoAnswer("daily_limit", { ...words, said: true })).toEqual({ giveBack: false, say: null });
    for (const kind of ["offline", "server", "unconfigured"] as const) expect(afterNoAnswer(kind, words)).toEqual({ giveBack: false, say: null });
  });
  it("gives a photo or voice note back, and only says to try again when that could help", () => {
    const photo = { ...words, attached: true };
    expect(afterNoAnswer("server", photo)).toEqual({ giveBack: true, say: "i couldn't take that in just now. it's still here, so try again in a moment, or type it." });
    expect(afterNoAnswer("code_off", photo)).toEqual({ giveBack: true, say: `${OFF} type it instead?` });
    expect(afterNoAnswer("daily_limit", { ...photo, said: true })).toEqual({ giveBack: true, say: "i can't take that in right now. type it instead?" });
  });
  it("never talks about codes or limits to someone in danger", () => {
    for (const kind of ["code_off", "daily_limit", "server"] as const)
      for (const attached of [true, false]) expect(afterNoAnswer(kind, { said: false, typed: "i want to die", earlier: [], attached })).toEqual({ giveBack: false, say: null });
  });
});

it("has no key anywhere in the app", () => {
  const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? files(join(dir, f.name)) : [join(dir, f.name)]));
  const found = files("src").filter((f) => /API_KEY|apiKey|x-goog-api-key|api\.openai\.com|generativelanguage/i.test(readFileSync(f, "utf8")));
  expect(found).toEqual([]);
});
