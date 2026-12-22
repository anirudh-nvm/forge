import {
  createContext,
  useContext,
  useState,
  useSyncExternalStore,
  useCallback,
  type ReactNode,
} from "react";
import { Platform } from "react-native";
import type { BrainInput, BrainOutput } from "../brain/types";
import type { CalendarEvent } from "../types/calendar";
import { generatePlan } from "../brain/Brain";
import { inviteCode } from "./InviteCode";
import { createForgeAI } from "./services/index";
import type { MentorTurnInput, MentorTurnResult } from "./services/MentorConversationService";

export type UnderstandSource = "llm" | "deterministic";

export type UnderstandResult = {
  output: BrainOutput;
  source: UnderstandSource;
};

type ConversationContextType = {
  understand: (
    input: string,
    priorities: string[],
    calendarEvents?: CalendarEvent[],
    preferredWindows?: BrainInput["preferredWindows"],
    /** Plan from this time instead of now (late night: "after I sleep"). */
    startAt?: Date
  ) => Promise<UnderstandResult>;
  /** One turn with the mentor: it hears, sees and answers. It never plans. */
  converse: (input: MentorTurnInput) => Promise<MentorTurnResult>;
  /** Whether voice, photos and video can be understood on this setup. */
  canAttach: boolean;
  isThinking: boolean;
  error: string | null;
};

const ConversationContext = createContext<ConversationContextType | null>(null);

let cachedAI: ReturnType<typeof createForgeAI> | null = null;

function getAI() {
  if (!cachedAI) {
    cachedAI = createForgeAI();
  }
  return cachedAI;
}

export function ConversationProvider({ children }: { children: ReactNode }) {
  const [isThinking, setThinking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const understand = useCallback(
    async (
      input: string,
      priorities: string[],
      calendarEvents?: CalendarEvent[],
      preferredWindows?: BrainInput["preferredWindows"],
      startAt?: Date
    ): Promise<UnderstandResult> => {
      setThinking(true);
      setError(null);

      try {
        // Planning stays on the device: parsing and scheduling never depend on
        // AI (docs/PRODUCT_SPEC.md). The mentor only helps put the day in words.
        const output = await generatePlan({ conversation: input, priorities, currentTime: startAt ?? new Date(), afterSleep: !!startAt, calendarEvents, preferredWindows });
        const source: UnderstandSource = output.reasoning.some((r) => r.includes("source: ai")) ? "llm" : "deterministic";
        return { output, source };
      } catch (e) {
        const message = e instanceof Error ? e.message : "unknown error";
        setError(message);
        throw e;
      } finally {
        setThinking(false);
      }
    },
    []
  );

  const converse = useCallback((input: MentorTurnInput) => getAI().conversation.respond(input), []);
  const codeStatus = useSyncExternalStore(inviteCode.subscribe, inviteCode.status);
  const canAttach = codeStatus === "on" && Platform.OS !== "web";

  return (
    <ConversationContext.Provider value={{ understand, converse, canAttach, isThinking, error }}>
      {children}
    </ConversationContext.Provider>
  );
}

export function useConversation() {
  const ctx = useContext(ConversationContext);
  if (!ctx) throw new Error("useConversation must be used within ConversationProvider");
  return ctx;
}
