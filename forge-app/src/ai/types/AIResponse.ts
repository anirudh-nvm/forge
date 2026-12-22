import type { InviteCode } from "../InviteCode";

export type AIMessageRole = "system" | "user" | "assistant";

export interface AIMessage {
  role: AIMessageRole;
  content: string;
  /** Photos, videos or voice notes sent along with the text. */
  media?: MediaPart[];
}

/** A file the model should look at or listen to, as base64. */
export interface MediaPart {
  mimeType: string;
  data: string;
}

export interface ChatParams {
  messages: AIMessage[];
  temperature?: number;
  maxTokens?: number;
  /** Telemetry bucket (planning / adjustment / reflection / mentor). */
  operation?: string;
  /** Someone is waiting on the answer: try the quicker model first. */
  fast?: boolean;
}

export interface UsageMetadata {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
}

export interface ChatResult {
  content: string;
  model: string;
  usage?: UsageMetadata;
}

export interface JSONResult<T> {
  data: T;
  model: string;
  usage?: UsageMetadata;
}

export type ProviderName = "gemini" | "openai" | "claude" | "deterministic";

export interface ProviderConfig {
  serverUrl?: string;
  invite?: Pick<InviteCode, "current" | "status" | "turnedOff" | "recheck">;
}

export interface ProviderStatus {
  name: ProviderName;
  model: string;
  configured: boolean;
}

export class AIProviderError extends Error {
  constructor(
    message: string,
    public readonly provider: ProviderName
  ) {
    super(message);
    this.name = "AIProviderError";
  }
}

export class AIProviderNotConfiguredError extends AIProviderError {
  constructor(provider: ProviderName) {
    super(`${provider} provider is not configured: no invite code.`, provider);
    this.name = "AIProviderNotConfiguredError";
  }
}

/** The invite code was switched off. */
export class InviteCodeError extends AIProviderError {
  constructor(provider: ProviderName) {
    super("the invite code was refused.", provider);
    this.name = "InviteCodeError";
  }
}

/** This code has used up its requests for today. */
export class DailyLimitError extends AIProviderError {
  constructor(provider: ProviderName) {
    super("today's requests are used up.", provider);
    this.name = "DailyLimitError";
  }
}

export class AIJSONParseError extends AIProviderError {
  constructor(
    provider: ProviderName,
    public readonly raw: string
  ) {
    super(`failed to parse JSON from ${provider}.`, provider);
    this.name = "AIJSONParseError";
  }
}