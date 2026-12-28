import { AIJSONParseError, AIProviderError, AIProviderNotConfiguredError, DailyLimitError, InviteCodeError } from "./types/AIResponse";

export type FailureKind =
  | "offline"
  | "rate_limited"
  | "server"
  | "parse"
  | "unconfigured"
  | "code_off"
  | "daily_limit"
  | "timeout"
  | "unknown";

/** Why the mentor didn't answer. What Forge says about it is up to NoAnswer. */
export function classifyError(error: unknown): FailureKind {
  if (error instanceof AIProviderNotConfiguredError) return "unconfigured";
  if (error instanceof InviteCodeError) return "code_off";
  if (error instanceof DailyLimitError) return "daily_limit";
  if (error instanceof AIJSONParseError) return "parse";
  if (error instanceof AIProviderError) {
    const status = error.message.match(/\b(429|500|502|503|504|404)\b/)?.[1];
    if (status === "429") return "rate_limited";
    if (status) return status === "404" ? "unknown" : "server";
  }
  const said = error instanceof Error ? error.message.toLowerCase() : "";
  if (/network|failed to fetch|offline/.test(said)) return "offline";
  return /timeout|timed out|aborted/.test(said) ? "timeout" : "unknown";
}
