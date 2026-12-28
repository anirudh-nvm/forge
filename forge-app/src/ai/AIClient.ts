import type { AIProvider } from "./providers/AIProvider";
import { GeminiProvider } from "./providers/GeminiProvider";
import { AIRequestCache } from "./AIRequestCache";
import { AIRequestLimiter } from "./AIRequestLimiter";
import { Logger } from "./debug/Logger";
import { aiAnalytics } from "./AIAnalytics";
import { tokenUsage } from "./metrics/TokenUsage";
import { redactPrompt, type AIOperation } from "./metrics/types";
import type { ChatParams, ChatResult, JSONResult, ProviderStatus, UsageMetadata } from "./types/AIResponse";

type Options = {
  cache?: AIRequestCache | null;
  limiter?: AIRequestLimiter | null;
  /** Ask every time, even for the same words (used in tests). */
  production?: boolean;
};

/**
 * The only thing Forge talks to when it needs a mentor's words. It never calls
 * Gemini or anyone else directly, so changing who answers happens in one place.
 * The same question within five minutes is asked once, and a burst of taps
 * becomes one request.
 */
export class AIClient {
  private readonly cache: AIRequestCache | null;
  private readonly limiter: AIRequestLimiter | null;

  constructor(private readonly provider: AIProvider = new GeminiProvider(), { cache, limiter, production = true }: Options = {}) {
    const counted = { onHit: () => aiAnalytics.recordCacheHit(), onMiss: () => aiAnalytics.recordCacheMiss() };
    this.cache = !production ? null : cache === undefined ? new AIRequestCache(counted) : cache;
    this.limiter = !production ? null : limiter === undefined ? new AIRequestLimiter() : limiter;
  }

  get name(): string {
    return this.provider.name;
  }

  status(): ProviderStatus {
    return this.provider.status();
  }

  isConfigured(): boolean {
    return this.provider.isConfigured();
  }

  chat(params: ChatParams): Promise<ChatResult> {
    return this.ask("chat", params, () => this.provider.chat(params), (result) => result.content);
  }

  json<T>(params: ChatParams): Promise<JSONResult<T>> {
    return this.ask("json", params, () => this.provider.json<T>(params), (result) => JSON.stringify(result.data));
  }

  private async ask<R extends { usage?: UsageMetadata }>(
    kind: "chat" | "json",
    params: ChatParams,
    call: () => Promise<R>,
    said: (result: R) => string
  ): Promise<R> {
    const key = this.keyFor(kind, params);
    const at = Date.now();
    const cached = Boolean(this.cache && key && this.cache.has(key));
    const once = () => (this.limiter && key ? this.limiter.run(key, call) : call());
    try {
      const result = await (this.cache && key ? this.cache.getOrCompute(key, once) : once());
      this.record(kind, params, { at, cached, response: said(result) });
      if (result.usage) tokenUsage.record(result.usage.inputTokens, result.usage.outputTokens, operationOf(params));
      return result;
    } catch (error) {
      this.record(kind, params, { at, cached, error });
      throw error;
    }
  }

  private record(kind: "chat" | "json", params: ChatParams, { at, cached, response, error }: { at: number; cached: boolean; response?: string; error?: unknown }): void {
    const success = response !== undefined;
    const request = { operation: operationOf(params), durationMs: Date.now() - at, success, cached, at };
    aiAnalytics.recordRequest(request);
    aiAnalytics.recordDebug({
      ...request,
      kind,
      prompt: redactPrompt(params.messages.map((m) => `${m.role}: ${m.content}`).join("\n")),
      response: redactPrompt(response ?? ""),
      error: error instanceof Error ? error.message : undefined,
    });
    Logger.log(`[ai] ${kind} ${success ? "ok" : "failed"}${cached ? " (cache)" : ""} in ${request.durationMs}ms`);
  }

  private keyFor(kind: "chat" | "json", params: ChatParams): string {
    // Two photos sent with the same words are different requests, and hashing
    // megabytes on the phone is slow. Attachments are never cached.
    if (params.messages.some((m) => m.media?.length)) return "";
    const content = params.messages.map((m) => `${m.role}:${m.content}`).join("|");
    return content ? AIRequestCache.keyFor(kind, content, String(params.temperature ?? 0)) : "";
  }
}

const operationOf = (params: ChatParams): AIOperation => (params.operation as AIOperation) ?? "unknown";
