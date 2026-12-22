import type { AIProvider } from "./AIProvider";
import type {
  AIMessage,
  ChatParams,
  ChatResult,
  JSONResult,
  ProviderConfig,
  ProviderName,
  ProviderStatus,
  UsageMetadata,
} from "../types/AIResponse";
import {
  AIProviderError,
  AIProviderNotConfiguredError,
  AIJSONParseError,
  DailyLimitError,
  InviteCodeError,
} from "../types/AIResponse";
import { Logger } from "../debug/Logger";

/** The server picks the Gemini model behind each. */
type Speed = "fast" | "main";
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
 * One function does all the work: ask() → Forge's server → Gemini → text.
 * The server holds the key; the app only has an invite code.
 * chat() and json() are thin wrappers over ask() so the provider
 * still satisfies the AIProvider interface. Nothing else touches
 * the wire.
 */
export class GeminiProvider implements AIProvider {
  readonly name = "gemini" as const;
  private readonly serverUrl?: string;
  private readonly invite?: ProviderConfig["invite"];
  lastUsage?: UsageMetadata;
  private lastModel?: string;

  constructor(config?: ProviderConfig) {
    this.serverUrl = config?.serverUrl;
    this.invite = config?.invite;
  }

  isConfigured(): boolean {
    return Boolean(this.serverUrl && this.invite?.current());
  }

  status(): ProviderStatus {
    return {
      name: this.name,
      model: this.lastModel ?? "chosen by the server",
      configured: this.isConfigured(),
    };
  }

  async ask(messages: AIMessage[], options?: AskOptions): Promise<string> {
    this.ensureConfigured();

    const body = JSON.stringify(buildGeminiBody(messages, options));
    const timeoutMs = messages.some((m) => m.media?.length) ? MEDIA_TIMEOUT_MS : TEXT_TIMEOUT_MS;
    const models: Speed[] = options?.fast ? ["fast", "main"] : ["main", "fast"];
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

  private async askModel(model: Speed, body: string, timeoutMs: number): Promise<string> {
    const code = this.ensureConfigured();
    const startedAt = Date.now();
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(`${this.serverUrl}/v1/ask/${model}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forge-code": code },
        body,
        signal: controller.signal,
      });

      if (!response.ok) {
        const detail = await response.text();
        const ours = ourError(detail);
        if (ours === "bad_code") {
          this.invite?.turnedOff(code);
          throw new InviteCodeError(this.name);
        }
        if (ours === "daily_limit") throw new DailyLimitError(this.name);
        Logger.warn(`[gemini] HTTP ${response.status} after ${Date.now() - startedAt}ms (${model})`);
        const message = `gemini returned ${response.status}: ${detail}`;
        throw TRY_OTHER_MODEL.has(response.status)
          ? new GeminiUnavailableError(message, this.name)
          : new AIProviderError(message, this.name);
      }

      const json = await response.json();
      Logger.log(`[gemini] ok in ${Date.now() - startedAt}ms (${model})`);
      this.lastUsage = extractUsage(json);
      this.lastModel = json?.modelVersion ?? model;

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

  async chat(params: ChatParams): Promise<ChatResult> {
    const text = await this.ask(params.messages, {
      temperature: params.temperature,
      maxTokens: params.maxTokens,
      fast: params.fast,
    });
    return { content: text, model: this.lastModel ?? "unknown", usage: this.lastUsage };
  }

  async json<T>(params: ChatParams): Promise<JSONResult<T>> {
    const text = await this.ask(params.messages, {
      temperature: params.temperature,
      maxTokens: params.maxTokens,
      fast: params.fast,
    });
    return {
      data: extractJSON<T>(text, this.name),
      model: this.lastModel ?? "unknown",
      usage: this.lastUsage,
    };
  }

  /** The code to send, or the reason there is none. */
  private ensureConfigured(): string {
    const code = this.serverUrl ? this.invite?.current() : null;
    if (code) return code;
    throw this.invite?.status() === "off" ? new InviteCodeError(this.name) : new AIProviderNotConfiguredError(this.name);
  }

  /** Opens the connection, and notices a code that was switched off. */
  async warmup(): Promise<void> {
    await this.invite?.recheck();
  }
}

/** Our server's own reason, as opposed to Gemini's. */
function ourError(body: string): string | null {
  try {
    const error = (JSON.parse(body) as { error?: unknown }).error;
    return typeof error === "string" ? error : null;
  } catch {
    return null;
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

export function extractJSON<T>(content: string, provider: ProviderName): T {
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