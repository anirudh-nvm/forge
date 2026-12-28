/**
 * Forge AI settings.
 *
 * Everything with EXPO_PUBLIC_ ends up inside the app, where anyone can read
 * it. So there is no AI key here: it lives on Forge's server (see /server),
 * and the app sends an invite code instead.
 *
 * Expo needs each variable written out as process.env.NAME to fill it in.
 */
export interface ForgeAIConfig {
  /** Where Forge's server is. Not a secret. */
  serverUrl?: string;
  /** Enables the Developer AI Panel (long-press the Forge logo). */
  devPanel: boolean;
}

export function getAIConfig(): ForgeAIConfig {
  return {
    serverUrl: process.env.EXPO_PUBLIC_FORGE_SERVER_URL?.replace(/\/+$/, "") || undefined,
    devPanel: process.env.EXPO_PUBLIC_AI_DEV_PANEL === "true",
  };
}
