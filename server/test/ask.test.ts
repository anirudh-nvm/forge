import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fingerprint } from "../src/codes";
import { handle } from "../src/index";
import { testEnv } from "./apply-migrations";

const CODE = "forge-7kqm-2xvd";
const OFF = "forge-7kqm-2xve";
const KEY = testEnv.GEMINI_API_KEY;
const today = () => new Date().toISOString().slice(0, 10);

type Sent = { url: string; headers: Headers; body: string };
let sent: Sent[] = [];
let answer: () => Response | Promise<Response>;
const send = (async (url: string, init: RequestInit) => {
  sent.push({ url, headers: new Headers(init.headers), body: await new Response(init.body).text() });
  return answer();
}) as unknown as typeof fetch;

function ask(path: string, { code = CODE, body = '{"contents":[]}', method = "POST", headers = {} }: { code?: string; body?: string; method?: string; headers?: Record<string, string> } = {}) {
  const request = new Request(`https://forge.test${path}`, {
    method,
    headers: { "content-type": "application/json", "cf-connecting-ip": "203.0.113.9", ...(code ? { "x-forge-code": code } : {}), ...(method === "POST" ? { "content-length": String(new TextEncoder().encode(body).length) } : {}), ...headers },
    ...(method === "POST" ? { body } : {}),
  });
  return handle(request, testEnv, send);
}
const counted = () => testEnv.DB.prepare("SELECT total, large FROM usage").first();

beforeEach(async () => {
  sent = [];
  answer = () => Response.json({ candidates: [] });
  await testEnv.DB.prepare("INSERT INTO codes VALUES (?1, 'tester 1', 1, ?3), (?2, 'tester 2', 0, ?3)")
    .bind(await fingerprint(CODE), await fingerprint(OFF), today()).run();
});
afterEach(() => vi.restoreAllMocks());

describe("who may ask", () => {
  it.each([["no code", ""], ["a made-up code", "forge-2222-2222"], ["a switched-off code", OFF], ["nonsense", "'; DROP TABLE codes"]])("refuses %s", async (_, code) => {
    for (const response of [await ask("/v1/ask/fast", { code }), await ask("/v1/code", { code, method: "GET" })]) {
      expect(response.status).toBe(401);
      expect(await response.json()).toEqual({ error: "bad_code" });
    }
    expect(sent).toEqual([]);
    expect(await counted()).toBeNull();
  });
  it("says when a code works, without counting it", async () => {
    const response = await ask("/v1/code", { code: "FORGE 7KQM 2XVD", method: "GET" });
    expect([response.status, await response.json()]).toEqual([200, { ok: true }]);
    expect(await counted()).toBeNull();
  });
});

describe("what reaches gemini", () => {
  it("is the same words, with our key and without who sent them", async () => {
    const response = await ask("/v1/ask/fast", { body: '{"contents":[{"parts":[{"text":"gym at 6 🙂"}]}]}' });
    expect([response.status, await response.json()]).toEqual([200, { candidates: [] }]);
    expect(sent).toHaveLength(1);
    expect(sent[0].url).toBe(`https://generativelanguage.googleapis.com/v1beta/models/${testEnv.FAST_MODEL}:generateContent`);
    expect(sent[0].body).toBe('{"contents":[{"parts":[{"text":"gym at 6 🙂"}]}]}');
    expect([...sent[0].headers.keys()].sort()).toEqual(["content-type", "x-goog-api-key"]);
    expect(sent[0].headers.get("x-goog-api-key")).toBe(KEY);
    expect(await counted()).toEqual({ total: 1, large: 0 });
  });
  it("uses the model the server chose", async () => {
    await ask("/v1/ask/main");
    expect(sent[0].url).toContain(`/models/${testEnv.MAIN_MODEL}:generateContent`);
  });
  it.each([["/v1/ask/other", "POST"], ["/v1beta/models/x:generateContent", "POST"], ["/v1/ask/fast/", "POST"], ["/", "GET"], ["/v1/ask/fast", "GET"], ["/v1/code", "POST"]])("has nothing at %s by %s", async (path, method) => {
    const response = await ask(path, { method });
    expect([response.status, await response.json()]).toEqual([404, { error: "not_found" }]);
    expect(sent).toEqual([]);
  });
});

describe("sizes", () => {
  it("counts photos, voice and video apart from words", async () => {
    await ask("/v1/ask/fast", { body: "x".repeat(200 * 1024 + 1) });
    await ask("/v1/ask/fast", { body: "x".repeat(200 * 1024) });
    expect(await counted()).toEqual({ total: 2, large: 1 });
  });
  it("refuses what is too big or doesn't say its size", async () => {
    const tooBig = await ask("/v1/ask/fast", { headers: { "content-length": String(25 * 1024 * 1024 + 1) } });
    expect([tooBig.status, await tooBig.json()]).toEqual([413, { error: "too_big" }]);
    for (const size of ["", "abc", "-5", "1e3"]) {
      const response = await ask("/v1/ask/fast", { headers: { "content-length": size } });
      expect([size, response.status, await response.json()]).toEqual([size, 411, { error: "too_big" }]);
    }
    expect(sent).toEqual([]);
    expect(await counted()).toBeNull();
  });
  it("carries a long video whole", async () => {
    const body = "a".repeat(19 * 1024 * 1024);
    expect((await ask("/v1/ask/fast", { body })).status).toBe(200);
    expect(sent[0].body.length).toBe(body.length);
  });
});

describe("limits and trouble", () => {
  it("stops at the daily limit, before asking", async () => {
    await testEnv.DB.prepare("INSERT INTO usage VALUES (?, ?, 300, 0)").bind(await fingerprint(CODE), today()).run();
    const response = await ask("/v1/ask/fast");
    expect([response.status, await response.json()]).toEqual([429, { error: "daily_limit" }]);
    expect(sent).toEqual([]);
  });
  it.each([200, 400, 404, 429, 500, 503])("passes gemini's %i on as it is", async (status) => {
    answer = () => Response.json({ error: { status: "SOMETHING" } }, { status });
    const response = await ask("/v1/ask/fast");
    expect([response.status, await response.json()]).toEqual([status, { error: { status: "SOMETHING" } }]);
  });
  it.each([
    [401, "UNAUTHENTICATED"], [403, "PERMISSION_DENIED"], [402, "payment required"],
    [400, 'API key not valid. "reason": "API_KEY_INVALID"'],
  ])("never blames their code when our key is refused (%i)", async (status, text) => {
    answer = () => new Response(text, { status });
    const response = await ask("/v1/ask/fast");
    expect([response.status, await response.json()]).toEqual([503, { error: "unavailable" }]);
  });
  it("says it's unavailable when gemini can't be reached, or our own records can't", async () => {
    answer = () => Promise.reject(new Error(`no route ${KEY}`));
    const response = await ask("/v1/ask/fast");
    expect([response.status, await response.json()]).toEqual([503, { error: "unavailable" }]);
    const broken = { ...testEnv, DB: { prepare: () => { throw new Error("down"); } } as unknown as D1Database };
    const other = await handle(new Request("https://forge.test/v1/code", { headers: { "x-forge-code": CODE } }), broken, send);
    expect(other.status).toBe(503);
  });
});

it("writes nothing down and gives nothing away", async () => {
  const spies = (["log", "info", "warn", "error", "debug"] as const).map((name) => vi.spyOn(console, name).mockImplementation(() => {}));
  const answers = [await ask("/v1/ask/fast"), await ask("/v1/ask/fast", { code: OFF }), await ask("/nope")];
  answer = () => Promise.reject(new Error("down"));
  answers.push(await ask("/v1/ask/main"));
  for (const response of answers) {
    const all = JSON.stringify([...response.headers]) + (await response.text());
    expect(all).not.toContain(KEY);
    expect(all).not.toContain(CODE);
  }
  for (const spy of spies) expect(spy).not.toHaveBeenCalled();
});
