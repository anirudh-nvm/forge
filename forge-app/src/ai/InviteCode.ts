import { StorageEngine } from "../storage/StorageEngine";
import { getAIConfig } from "./config/env";

/**
 * The code that lets this phone talk to the AI through Forge's server.
 * It isn't a password: it can be switched off, and holds nothing private.
 */

export type CodeStatus = "none" | "on" | "off";
export type InviteCode = ReturnType<typeof createInviteCode>;

const CHECK_MS = 8000;

/** As the server writes it, or null when it can't be a code. */
function tidy(typed: string): string | null {
  const plain = typed.toLowerCase().replace(/[^a-z0-9]/g, "");
  const letters = plain.length === 8 ? plain : plain.replace(/^forge/, "");
  return letters.length === 8 ? `forge-${letters.slice(0, 4)}-${letters.slice(4)}` : null;
}

export function createInviteCode(serverUrl: string | undefined) {
  let code: string | null = null;
  let off = false;
  let loading: Promise<void> | null = null;
  const listeners = new Set<() => void>();

  const set = (nextCode: string | null, nextOff: boolean) => {
    if (code === nextCode && off === nextOff) return;
    code = nextCode;
    off = nextOff;
    listeners.forEach((fn) => fn());
  };

  async function check(asked: string): Promise<"ok" | "unknown" | "unreachable"> {
    if (!serverUrl) return "unreachable";
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), CHECK_MS);
    try {
      const response = await fetch(`${serverUrl}/v1/code`, { headers: { "x-forge-code": asked }, signal: controller.signal });
      const body = (await response.json()) as { ok?: boolean; error?: string };
      if (body.ok === true) return "ok";
      return body.error === "bad_code" ? "unknown" : "unreachable";
    } catch {
      return "unreachable";
    } finally {
      clearTimeout(timer);
    }
  }

  const invite = {
    load(): Promise<void> {
      loading ??= StorageEngine.loadInviteCode()
        .then((saved) => {
          if (saved && !code) set(saved, false);
        })
        .catch(() => {});
      return loading;
    },
    /** Null when there is none, or it was switched off. */
    current: () => (off ? null : code),
    status: (): CodeStatus => (!code ? "none" : off ? "off" : "on"),
    async try(typed: string): Promise<"ok" | "unknown" | "unreachable"> {
      const asked = tidy(typed);
      if (!asked) return "unknown";
      const answer = await check(asked);
      if (answer === "ok") {
        await StorageEngine.saveInviteCode(asked);
        set(asked, false);
      }
      return answer;
    },
    /** They don't want what they say to go to the AI any more. */
    async remove(): Promise<void> {
      await StorageEngine.saveInviteCode(null);
      set(null, false);
    },
    /** Notices a code that was switched off, or back on, since last time. */
    async recheck(): Promise<void> {
      await invite.load();
      const asked = code;
      if (!asked) return;
      const answer = await check(asked);
      if (code === asked && answer !== "unreachable") set(asked, answer === "unknown");
    },
    /** The server refused this code. A newer one is left alone. */
    turnedOff(refused: string): void {
      if (code === refused) set(code, true);
    },
    subscribe(fn: () => void): () => void {
      listeners.add(fn);
      return () => void listeners.delete(fn);
    },
  };
  return invite;
}

/** The one this app uses. */
export const inviteCode = createInviteCode(getAIConfig().serverUrl);
