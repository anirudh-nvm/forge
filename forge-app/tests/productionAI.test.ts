import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { sha256 } from "../src/ai/debug/sha256";
import { Logger, AI_DEBUG } from "../src/ai/debug/Logger";
import { AIRequestLimiter } from "../src/ai/AIRequestLimiter";
import { AIRequestCache } from "../src/ai/AIRequestCache";
import { classifyError } from "../src/ai/GracefulFailure";
import {
  AIJSONParseError,
  AIProviderError,
  AIProviderNotConfiguredError,
  DailyLimitError,
  InviteCodeError,
} from "../src/ai/types/AIResponse";
import { AIClient } from "../src/ai/AIClient";
import type { AIProvider } from "../src/ai/providers/AIProvider";

describe("sha256", () => {
  it("matches NIST test vectors", () => {
    expect(sha256("")).toBe("e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
    expect(sha256("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });

  it("is deterministic", () => {
    expect(sha256("college till 2")).toBe(sha256("college till 2"));
  });

  it("differs for different inputs", () => {
    expect(sha256("college till 2")).not.toBe(sha256("move gym later"));
  });
});

describe("Logger", () => {
  const originalLog = console.log;
  const originalError = console.error;

  beforeEach(() => {
    console.log = vi.fn();
    console.error = vi.fn();
    console.warn = vi.fn();
  });

  afterEach(() => {
    console.log = originalLog;
    console.error = originalError;
    vi.restoreAllMocks();
  });

  it("exports a boolean flag", () => {
    expect(typeof AI_DEBUG).toBe("boolean");
  });

  it("exposes log/warn/error/info", () => {
    for (const fn of ["log", "warn", "error", "info"]) {
      expect(typeof (Logger as Record<string, unknown>)[fn]).toBe("function");
    }
  });
});

describe("AIRequestLimiter", () => {
  it("coalesces burst calls into one execution", async () => {
    const limiter = new AIRequestLimiter({ windowMs: 100 });
    let executions = 0;

    const work = async () => {
      executions++;
      await new Promise((r) => setTimeout(r, 20));
      return "result";
    };

    const [a, b, c] = await Promise.all([
      limiter.run("tap", work),
      limiter.run("tap", work),
      limiter.run("tap", work),
    ]);

    expect(a).toBe("result");
    expect(b).toBe("result");
    expect(c).toBe("result");
    expect(executions).toBe(1);
  });

  it("allows a new call after the window closes", async () => {
    const limiter = new AIRequestLimiter({ windowMs: 30 });
    let executions = 0;
    const work = async () => {
      executions++;
      return "result";
    };

    await limiter.run("tap", work);
    await new Promise((r) => setTimeout(r, 60));
    await limiter.run("tap", work);

    expect(executions).toBe(2);
  });

  it("tracks pending keys while busy", async () => {
    const limiter = new AIRequestLimiter({ windowMs: 50 });
    const work = async () => {
      await new Promise((r) => setTimeout(r, 10));
      return "ok";
    };

    const promise = limiter.run("tap", work);
    expect(limiter.pendingKeys).toContain("tap");
    expect(limiter.isBusy).toBe(true);
    await promise;
  });
});

describe("AIRequestCache", () => {
  it("returns null on a miss", () => {
    const cache = new AIRequestCache({ ttlMs: 5000 });
    expect(cache.get("nope")).toBeNull();
  });

  it("stores and returns within ttl", () => {
    const cache = new AIRequestCache({ ttlMs: 5000 });
    cache.set("k", { ok: true });
    expect(cache.get("k")).toEqual({ ok: true });
  });

  it("expires after ttl", async () => {
    const cache = new AIRequestCache({ ttlMs: 20 });
    cache.set("k", "v");
    await new Promise((r) => setTimeout(r, 40));
    expect(cache.get("k")).toBeNull();
  });

  it("getOrCompute hits the cache without recomputing", async () => {
    const cache = new AIRequestCache({ ttlMs: 5000 });
    let computes = 0;
    const compute = async () => {
      computes++;
      return "expensive";
    };

    const first = await cache.getOrCompute("k", compute);
    const second = await cache.getOrCompute("k", compute);

    expect(first).toBe("expensive");
    expect(second).toBe("expensive");
    expect(computes).toBe(1);
  });

  it("keys are SHA256 of the content", () => {
    const key = AIRequestCache.keyFor("college till 2", "0.2");
    expect(key).toBe(sha256("college till 2\u00000.2"));
  });
});

describe("why there was no answer", () => {
  it.each([
    [new AIProviderError("gemini returned 429: too many", "gemini"), "rate_limited"],
    [new AIProviderError("gemini returned 503: busy", "gemini"), "server"],
    [new AIProviderError("gemini returned 404: no such model", "gemini"), "unknown"],
    [new AIProviderError("gemini request failed: Network request failed", "gemini"), "offline"],
    [new AIProviderError("gemini request timed out after 15s", "gemini"), "timeout"],
    [new AIJSONParseError("gemini", "not json"), "parse"],
    [new AIProviderNotConfiguredError("gemini"), "unconfigured"],
    [new InviteCodeError("gemini"), "code_off"],
    [new DailyLimitError("gemini"), "daily_limit"],
    [new Error("Network request failed"), "offline"],
    [new Error("weird thing"), "unknown"],
    ["not even an error", "unknown"],
  ])("%s is %s", (error, kind) => {
    expect(classifyError(error)).toBe(kind);
  });
});

describe("AIClient production layer", () => {
  function countingProvider(executions: { count: number }): AIProvider {
    return {
      name: "gemini",
      isConfigured: () => true,
      status: () => ({ name: "gemini", model: "m", configured: true }),
      async chat() {
        executions.count++;
        return { content: "reply", model: "m" };
      },
      async json<T>() {
        executions.count++;
        return { data: { ok: true } as T, model: "m" };
      },
    };
  }

  it("caches identical chat calls", async () => {
    const executions = { count: 0 };
    const client = new AIClient(countingProvider(executions));
    const params = { messages: [{ role: "user" as const, content: "hello" }] };

    const a = await client.chat(params);
    const b = await client.chat(params);

    expect(a.content).toBe("reply");
    expect(b.content).toBe("reply");
    expect(executions.count).toBe(1);
  });

  it("coalesces concurrent identical json calls into one request", async () => {
    const executions = { count: 0 };
    const client = new AIClient(countingProvider(executions));
    const params = { messages: [{ role: "user" as const, content: "same prompt" }] };

    const results = await Promise.all([
      client.json<{ ok: boolean }>(params),
      client.json<{ ok: boolean }>(params),
      client.json<{ ok: boolean }>(params),
    ]);

    expect(results.every((r) => r.data.ok)).toBe(true);
    expect(executions.count).toBe(1);
  });

  it("skips the production layer when disabled", async () => {
    const executions = { count: 0 };
    const client = new AIClient(countingProvider(executions), { production: false });
    const params = { messages: [{ role: "user" as const, content: "hello" }] };

    await client.chat(params);
    await client.chat(params);

    expect(executions.count).toBe(2);
  });

  it("does not cache failed calls", async () => {
    let shouldFail = true;
    const provider: AIProvider = {
      name: "gemini",
      isConfigured: () => true,
      status: () => ({ name: "gemini", model: "m", configured: true }),
      async chat() {
        if (shouldFail) throw new Error("boom");
        return { content: "ok", model: "m" };
      },
      async json<T>() {
        return { data: {} as T, model: "m" };
      },
    };
    const client = new AIClient(provider);
    const params = { messages: [{ role: "user" as const, content: "flaky" }] };

    await expect(client.chat(params)).rejects.toThrow("boom");
    shouldFail = false;
    const result = await client.chat(params);
    expect(result.content).toBe("ok");
  });
});