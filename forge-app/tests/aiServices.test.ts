import { describe, it, expect } from "vitest";
import { jsonWithRetry, type JSONCapable } from "../src/ai/RetryEngine";
import { getAIConfig } from "../src/ai/config/env";
import { createForgeAI } from "../src/ai/services";
import { AIJSONParseError } from "../src/ai/types/AIResponse";

describe("RetryEngine", () => {
  it("succeeds on the first attempt", async () => {
    const provider: JSONCapable = {
      async json<T>() {
        return { data: { ok: true } as T, model: "m" };
      },
    };
    const out = await jsonWithRetry<{ ok: boolean }>(provider, {
      messages: [{ role: "user", content: "hi" }],
    });
    expect(out.data.ok).toBe(true);
  });

  it("retries and succeeds when the first response is bad json", async () => {
    let calls = 0;
    const provider: JSONCapable = {
      async json<T>() {
        calls++;
        if (calls === 1) throw new AIJSONParseError("gemini", "sure! here: not-json");
        return { data: { ok: true } as T, model: "m" };
      },
    };

    const out = await jsonWithRetry<{ ok: boolean }>(provider, {
      messages: [{ role: "user", content: "hi" }],
    });
    expect(calls).toBe(2);
    expect(out.data.ok).toBe(true);
  });

  it("adds corrective feedback to the follow-up request", async () => {
    let calls = 0;
    const provider: JSONCapable = {
      async json<T>(params: { messages: { role: "system" | "user" | "assistant"; content: string }[]; temperature?: number; maxTokens?: number }) {
        calls++;
        if (calls === 1) throw new AIJSONParseError("gemini", "nope");
        expect(params.messages.length).toBe(3);
        expect(params.messages[2].content).toContain("ONLY valid JSON");
        return { data: { ok: true } as T, model: "m" };
      },
    };

    await jsonWithRetry<{ ok: boolean }>(provider, {
      messages: [{ role: "user", content: "hi" }],
    });
    expect(calls).toBe(2);
  });

  it("gives up and rethrows after maxAttempts", async () => {
    let calls = 0;
    const provider: JSONCapable = {
      async json() {
        calls++;
        throw new AIJSONParseError("gemini", "nope");
      },
    };

    await expect(
      jsonWithRetry(provider, { messages: [{ role: "user", content: "hi" }] }, { maxAttempts: 2 })
    ).rejects.toThrow(AIJSONParseError);
    expect(calls).toBe(2);
  });

  it("does not retry on a non-parse error", async () => {
    let calls = 0;
    const provider: JSONCapable = {
      async json() {
        calls++;
        throw new Error("network down");
      },
    };

    await expect(
      jsonWithRetry(provider, { messages: [{ role: "user", content: "hi" }] })
    ).rejects.toThrow("network down");
    expect(calls).toBe(1);
  });
});

describe("env config", () => {
  it("knows where the server is, and nothing secret", () => {
    delete process.env.EXPO_PUBLIC_FORGE_SERVER_URL;
    expect(getAIConfig()).toEqual({ serverUrl: undefined, devPanel: false });
    process.env.EXPO_PUBLIC_FORGE_SERVER_URL = "https://forge.test/";
    expect(getAIConfig().serverUrl).toBe("https://forge.test");
    delete process.env.EXPO_PUBLIC_FORGE_SERVER_URL;
  });
});

describe("createForgeAI", () => {
  it("reports unconfigured without a code", () => {
    const ai = createForgeAI();
    expect(ai.client.isConfigured()).toBe(false);
    expect(typeof ai.conversation.respond).toBe("function");
  });
});
