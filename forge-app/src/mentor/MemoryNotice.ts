/** The small line under a reply: what Forge saved, or what it is asking about. */
import { describeMemory, shortDate, type MemoryOffer, type ToldMemory } from "./ToldMemory";
import { forgetTold, keepOffer, undoOffer } from "./ToldMemoryStore";

export type MemoryNotice =
  | { state: "saved" | "asking" | "undone" | "declined"; offer: MemoryOffer }
  | { state: "forget_asking" | "forgotten" | "kept"; memory: ToldMemory }
  | { state: "full" | "failed" };

export type NoticeAction = "undo" | "yes" | "no";

export function noticeText(n: MemoryNotice): { text: string; actions: NoticeAction[] } | null {
  switch (n.state) {
    case "saved": {
      const was = n.offer.memory.on && n.offer.replaced?.on ? ` (was ${shortDate(n.offer.replaced.on)})` : "";
      return { text: `i'll remember: ${describeMemory(n.offer.memory)}${was}`, actions: ["undo"] };
    }
    case "asking":
      return { text: `want me to remember this? ${describeMemory(n.offer.memory)}`, actions: ["yes", "no"] };
    case "forget_asking":
      return { text: `forget "${describeMemory(n.memory).replace(/"/g, "")}"?`, actions: ["yes", "no"] };
    case "undone":
    case "forgotten":
      return { text: "forgotten.", actions: [] };
    case "full":
      return { text: "my memory is full. tap to make room.", actions: [] };
    case "failed":
      return { text: "i couldn't save that.", actions: [] };
    case "declined":
    case "kept":
      return null;
  }
}

/** Talking on without answering counts as no. */
export function closeOpenQuestion(n: MemoryNotice): MemoryNotice {
  if (n.state === "asking") return { state: "declined", offer: n.offer };
  if (n.state === "forget_asking") return { state: "kept", memory: n.memory };
  return n;
}

async function save(offer: MemoryOffer, since?: number): Promise<MemoryNotice> {
  try {
    const { replaced: _, ...rest } = offer;
    const replaced = await keepOffer(offer, since);
    return { state: "saved", offer: replaced ? { ...rest, replaced } : rest };
  } catch {
    return { state: "failed" };
  }
}

/** Carries out what the mentor's turn allows without asking, and says what happened. */
export async function noticeFor(turn: {
  remember: MemoryOffer | null;
  forget: ToldMemory | null;
}, since?: number): Promise<MemoryNotice | undefined> {
  if (turn.forget) return { state: "forget_asking", memory: turn.forget };
  if (!turn.remember) return undefined;
  if (turn.remember.status === "ask") return { state: "asking", offer: turn.remember };
  return turn.remember.status === "full" ? { state: "full" } : save(turn.remember, since);
}

/** The user's tap. Comes back unchanged if it could not be done. */
export async function answerNotice(n: MemoryNotice, action: NoticeAction): Promise<MemoryNotice> {
  if (action === "no") return closeOpenQuestion(n);
  if (n.state === "asking" && action === "yes") return save(n.offer);
  try {
    if (n.state === "saved" && action === "undo") {
      await undoOffer(n.offer);
      return { state: "undone", offer: n.offer };
    }
    if (n.state === "forget_asking" && action === "yes") {
      await forgetTold(n.memory.id);
      return { state: "forgotten", memory: n.memory };
    }
  } catch {
    // Still there, so the line stays as it was and can be tapped again.
  }
  return n;
}
