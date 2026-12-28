import { describe, it, expect } from "vitest";
import { AIClient } from "../src/ai/AIClient";
import type { AIProvider } from "../src/ai/providers/AIProvider";
import { extractJSON, GeminiProvider } from "../src/ai/providers/GeminiProvider";
import {
  AIProviderNotConfiguredError,
  AIJSONParseError,
} from "../src/ai/types/AIResponse";

describe("AIProvider interface", () => {
  it("all providers implement the same shape", () => {
    const providers: AIProvider[] = [new GeminiProvider()];
    for (const provider of providers) {
      expect(typeof provider.chat).toBe("function");
      expect(typeof provider.json).toBe("function");
      expect(typeof provider.status).toBe("function");
      expect(typeof provider.isConfigured).toBe("function");
      expect(["gemini", "openai", "claude", "deterministic"]).toContain(provider.name);
    }
  });

  it("reports not configured without an invite code", () => {
    const provider = new GeminiProvider();
    expect(provider.isConfigured()).toBe(false);
    expect(provider.status().configured).toBe(false);
  });

  it("is configured when there is an invite code", () => {
    const provider = new GeminiProvider({ serverUrl: "https://forge.test", invite: { current: () => "forge-7kqm-2xvd", status: () => "on", turnedOff: () => {} } });
    expect(provider.isConfigured()).toBe(true);
    expect(provider.status().configured).toBe(true);
  });
});

describe("extractJSON", () => {
  it("parses plain JSON", () => {
    const out = extractJSON<{ a: number }>('{"a": 1}', "openai");
    expect(out.a).toBe(1);
  });

  it("strips markdown fences", () => {
    const out = extractJSON<{ a: number }>('```json\n{"a": 2}\n```', "gemini");
    expect(out.a).toBe(2);
  });

  it("finds JSON inside prose", () => {
    const out = extractJSON<{ ok: boolean }>(
      'sure, here you go: {"ok": true} hope that helps',
      "openai"
    );
    expect(out.ok).toBe(true);
  });

  it("throws a parse error for non-json", () => {
    expect(() => extractJSON("not json at all", "gemini")).toThrow(AIJSONParseError);
  });
});

describe("AIClient", () => {
  it("says it isn't set up when there is no invite code", async () => {
    await expect(new AIClient().chat({ messages: [{ role: "user", content: "hi" }] })).rejects.toThrow(AIProviderNotConfiguredError);
  });
});
