import { AIClient } from "../AIClient";
import { GeminiProvider } from "../providers/GeminiProvider";
import { getAIConfig } from "../config/env";
import { inviteCode } from "../InviteCode";
import { createIntentService, type IntentService } from "./IntentService";
import { createReflectionService, type ReflectionService } from "./ReflectionService";
import { createMentorService, type MentorService } from "./MentorService";
import { createMentorConversationService, type MentorConversationService } from "./MentorConversationService";
import { aiAnalytics } from "../AIAnalytics";
import { tokenUsage } from "../metrics/TokenUsage";
import { healthScore } from "../metrics/HealthScore";
import { aiStats } from "../metrics/AIStats";

export type ForgeAIServices = {
  client: AIClient;
  intent: IntentService;
  reflection: ReflectionService;
  mentor: MentorService;
  conversation: MentorConversationService;
  metrics: {
    analytics: typeof aiAnalytics;
    tokens: typeof tokenUsage;
    health: typeof healthScore;
    stats: typeof aiStats;
  };
};

/**
 * Build the single AI stack Forge uses.
 *
 * It talks to Forge's server with an invite code. Without one, services fall back to deterministic logic
 * and the app keeps working offline.
 */
export function createForgeAI(): ForgeAIServices {
  const client = new AIClient(new GeminiProvider({ serverUrl: getAIConfig().serverUrl, invite: inviteCode }));

  return {
    client,
    intent: createIntentService(client),
    reflection: createReflectionService(client),
    mentor: createMentorService(client),
    conversation: createMentorConversationService(client),
    metrics: {
      analytics: aiAnalytics,
      tokens: tokenUsage,
      health: healthScore,
      stats: aiStats,
    },
  };
}