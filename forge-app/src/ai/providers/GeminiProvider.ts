import type { AIProvider } from "./AIProvider";
import type {
  AIMessage,
  ChatParams,
  ChatResult,
  JSONResult,
  ProviderConfig,
  ProviderStatus,
  UsageMetadata,
} from "../types/AIResponse";
import {
  AIProviderError,
  AIProviderNotConfiguredError,
  AIJSONParseError,
} from "../types/AIResponse";
import { Logger } from "../debug/Logger";

const DEFAULT_MODEL = "gemini-flash-latest";
const DEFAULT_FAST_MODEL = "gemini-flash-lite-latest";
const TEXT_TIMEOUT_MS = 15000;
const MEDIA_TIMEOUT_MS = 30000;
/** Busy or broken on their side: worth asking the other model. */
const TRY_OTHER_MODEL = new Set([429, 500, 502, 503, 504]);

export type AskOptions = {
  temperature?: number;
  maxTokens?: number;
  fast?: boolean;
};

/**
 * GeminiProvider
 *
 * One function does all the work: ask() → Gemini API → text.
 * chat() and json() are thin wrappers over ask() so the provider
 * still satisfies the AIProvider interface. Nothing else touches
 * the wire.
 */
export class GeminiProvider implements AIProvider {
  readonly name = "gemini" as const;
  private readonly apiKey?: string;
  private readonly model: string;
  private readonly fastModel: string;
  private readonly baseUrl: string;
  lastUsage?: UsageMetadata;
  private lastModel?: string;

  constructor(config?: ProviderConfig) {
    this.apiKey = config?.apiKey;
    this.model = config?.model ?? DEFAULT_MODEL;
    this.fastModel = config?.fastModel ?? DEFAULT_FAST_MODEL;
    this.baseUrl = config?.baseUrl ?? "https://generativelanguage.googleapis.com/v1beta";
  }

  isConfigured(): boolean {
    return Boolean(this.apiKey);
  }

  status(): ProviderStatus {
    return {
      name: this.name,
      model: this.model,
      configured: this.isConfigured(),
    };
  }

  async ask(messages: AIMessage[], options?: AskOptions): Promise<string> {
    this.ensureConfigured();

    const body = JSON.stringify(buildGeminiBody(messages, options));
    const timeoutMs = messages.some((m) => m.media?.length) ? MEDIA_TIMEOUT_MS : TEXT_TIMEOUT_MS;
    const order = options?.fast ? [this.fastModel, this.model] : [this.model, this.fastModel];
    const models = [...new Set(order)];
    // Overload comes and goes in a moment: when someone is waiting, ask once more.
    if (options?.fast) models.push(models[0]);

    for (const [i, model] of models.entries()) {
      try {
        return await this.askModel(model, body, timeoutMs);
      } catch (e) {
        const last = i === models.length - 1;
        if (last || !(e instanceof GeminiUnavailableError)) throw e;
        Logger.warn(`[gemini] ${model} unavailable, trying ${models[i + 1]}`);
        if (i === models.length - 2 && options?.fast) {
          if (e.slow) throw e; // Already waited long enough.
          await new Promise((resolve) => setTimeout(resolve, 800));
        }
      }
    }
    throw new AIProviderError("gemini has no model to ask", this.name);
  }

  private async askModel(model: string, body: string, timeoutMs: number): Promise<string> {
    const startedAt = Date.now();
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(`${this.baseUrl}/models/${model}:generateContent`, {
        method: "POST",
        headers: this.headers(),
        body,
        signal: controller.signal,
      });

      if (!response.ok) {
        const detail = await response.text();
        Logger.warn(`[gemini] HTTP ${response.status} after ${Date.now() - startedAt}ms (${model})`);
        const message = `gemini returned ${response.status}: ${detail}`;
        throw TRY_OTHER_MODEL.has(response.status)
          ? new GeminiUnavailableError(message, this.name)
          : new AIProviderError(message, this.name);
      }

      const json = await response.json();
      Logger.log(`[gemini] ok in ${Date.now() - startedAt}ms (${model})`);
      this.lastUsage = extractUsage(json);
      this.lastModel = model;

      return (
        json?.candidates?.[0]?.content?.parts
          ?.map((p: { text?: string }) => p.text ?? "")
          .join("") ?? ""
      );
    } catch (e) {
      if (e instanceof AIProviderError) throw e;
      if (e instanceof Error && e.name === "AbortError") {
        throw new GeminiUnavailableError(`gemini request timed out after ${timeoutMs / 1000}s`, this.name, true);
      }
      throw new AIProviderError(
        `gemini request failed: ${e instanceof Error ? e.message : "unknown error"}`,
        this.name
      );
    } finally {
      clearTimeout(timeoutId);
    }
  }

  /** The key goes in a header, not the URL, so it can't end up in logs. */
  private headers(): Record<string, string> {
    return { "Content-Type": "application/json", "x-goog-api-key": this.apiKey ?? "" };
  }

  async chat(params: ChatParams): Promise<ChatResult> {
    const text = await this.ask(params.messages, {
      temperature: params.temperature,
      maxTokens: params.maxTokens,
      fast: params.fast,
    });
    return { content: text, model: this.lastModel ?? this.model, usage: this.lastUsage };
  }

  async json<T>(params: ChatParams): Promise<JSONResult<T>> {
    const text = await this.ask(params.messages, {
      temperature: params.temperature,
      maxTokens: params.maxTokens,
      fast: params.fast,
    });
    return {
      data: extractJSON<T>(text, this.name),
      model: this.lastModel ?? this.model,
      usage: this.lastUsage,
    };
  }

  private ensureConfigured(): void {
    if (!this.isConfigured()) {
      throw new AIProviderNotConfiguredError(this.name);
    }
  }

  async warmup(): Promise<void> {
    if (!this.isConfigured()) return;
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 5000);
      await fetch(
        `${this.baseUrl}/models/${this.model}:generateContent`,
        {
          method: "POST",
          headers: this.headers(),
          body: JSON.stringify({
            contents: [{ role: "user", parts: [{ text: "hi" }] }],
            generationConfig: { maxOutputTokens: 1 },
          }),
          signal: controller.signal,
        }
      );
      clearTimeout(timeoutId);
      Logger.log("[gemini] connection warmed up");
    } catch {
      // warmup is best-effort — don't block the app
    }
  }
}

/** Busy, broken or too slow: another model may still answer. */
class GeminiUnavailableError extends AIProviderError {
  constructor(message: string, provider: "gemini", readonly slow = false) {
    super(message, provider);
  }
}

/**
 * Gemini has no "system" role: a system message inside `contents` is refused
 * with a 400. System messages go in `systemInstruction` instead.
 */
export function buildGeminiBody(messages: AIMessage[], options?: AskOptions) {
  const system = messages.filter((m) => m.role === "system").map((m) => m.content).join("\n\n");
  return {
    ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
    contents: messages
      .filter((m) => m.role !== "system")
      .map((m) => ({
        role: m.role === "assistant" ? "model" : "user",
        parts: [
          ...(m.media ?? []).map((p) => ({ inlineData: { mimeType: p.mimeType, data: p.data } })),
          { text: m.content },
        ],
      })),
    generationConfig: {
      temperature: options?.temperature ?? 0.7,
      maxOutputTokens: options?.maxTokens ?? 1024,
    },
  };
}

function extractUsage(json: unknown): UsageMetadata | undefined {
  const u = (json as { usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; totalTokenCount?: number } })
    ?.usageMetadata;
  if (!u) return undefined;
  const input = u.promptTokenCount ?? 0;
  const output = u.candidatesTokenCount ?? 0;
  return {
    inputTokens: input,
    outputTokens: output,
    totalTokens: u.totalTokenCount ?? input + output,
  };
}

export function extractJSON<T>(content: string, provider: "gemini" | "openai" | "claude"): T {
  const cleaned = content
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/```\s*$/, "");

  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) {
    throw new AIJSONParseError(provider, content);
  }

  try {
    return JSON.parse(cleaned.slice(start, end + 1)) as T;
  } catch {
    throw new AIJSONParseError(provider, content);
  }
}