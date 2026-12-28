import { AIClient } from "../AIClient";
import { GeminiProvider } from "../providers/GeminiProvider";
import { getAIConfig } from "../config/env";
import { inviteCode } from "../InviteCode";
import { createMentorConversationService, type MentorConversationService } from "./MentorConversationService";
import { aiAnalytics } from "../AIAnalytics";
import { tokenUsage } from "../metrics/TokenUsage";
import { healthScore } from "../metrics/HealthScore";
import { aiStats } from "../metrics/AIStats";

export type ForgeAIServices = {
  client: AIClient;
  conversation: MentorConversationService;
  metrics: {
    analytics: typeof aiAnalytics;
    tokens: typeof tokenUsage;
    health: typeof healthScore;
    stats: typeof aiStats;
  };
};

/**
 * The one AI connection Forge uses. It talks to Forge's server with an invite
 * code; without one, planning and the promises keep working offline.
 */
export function createForgeAI(): ForgeAIServices {
  const client = new AIClient(new GeminiProvider({ serverUrl: getAIConfig().serverUrl, invite: inviteCode }));
  return {
    client,
    conversation: createMentorConversationService(client),
    metrics: { analytics: aiAnalytics, tokens: tokenUsage, health: healthScore, stats: aiStats },
  };
}

let shared: ForgeAIServices | null = null;

/** The connection every screen shares, made the first time one needs it. */
export function forgeAI(): ForgeAIServices {
  return (shared ??= createForgeAI());
}
