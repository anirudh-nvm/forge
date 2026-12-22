import { useCallback, useEffect, useRef, useState } from "react";
import { useConversation } from "../ai/ConversationProvider";
import type { MentorTurnResult } from "../ai/services/MentorConversationService";
import type { MediaPart } from "../ai/types/AIResponse";
import type { ChatMessage } from "../components/conversation/MessageBubble";
import { useForge } from "../context/ForgeContext";
import { forgeDate } from "../day/ForgeDay";
import {
  AttachmentTooLargeError,
  MAX_VIDEO_SECONDS,
  discardVoiceNote,
  readAttachments,
  type Attachment,
} from "../media/Attachments";
import { loadMentorEvidence } from "../mentor/MentorEvidence";
import { answerNotice, closeOpenQuestion, noticeFor, type MemoryNotice, type NoticeAction } from "../mentor/MemoryNotice";
import { agree, withQuestion, type PlannedDay } from "../mentor/MentorChanges";
import type { DayChange } from "../day/PlaceChanges";
import { afterNoAnswer } from "../mentor/NoAnswer";
import type { ToldMemory } from "../mentor/ToldMemory";
import { loadTold, memoryEra } from "../mentor/ToldMemoryStore";
import type { MentorPersonality } from "../onboarding/OnboardingTypes";
import type { EnergyLevel } from "../types/companion";

type SendContext = {
  daySoFar: string;
  energy?: EnergyLevel;
  personality: MentorPersonality;
  now: Date;
  /** Set when the day is already planned and they are changing it. */
  planned?: PlannedDay;
};

/** What they have said themselves, typed or out loud. */
export const said = (messages: ChatMessage[]) => messages.filter((m) => m.role === "user").map((m) => m.text);

/**
 * Talking with the mentor: the messages, the message being written, sending,
 * and what Forge remembers from it. Any screen can hold a conversation with it.
 */
export function useMentorChat(opening?: string) {
  const { userName, lifeDirection, priorities } = useForge();
  const { converse } = useConversation();
  const [messages, setMessages] = useState<ChatMessage[]>(() => (opening ? [{ id: "opening", role: "forge", text: opening }] : []));
  const [input, setInput] = useState("");
  const [attachment, setAttachment] = useState<Attachment | null>(null);
  // A voice note that didn't get through, kept so it needn't be said twice.
  const [unheard, setUnheard] = useState<Attachment | null>(null);
  // Today as understood so far. Nothing is planned until the user says so.
  const [day, setDay] = useState("");
  // On a planned day: what they agreed to change. Nothing changes until they tap.
  const [changes, setChanges] = useState<DayChange[]>([]);
  const [thinking, setThinking] = useState(false);
  const [mentorHasSpoken, setMentorHasSpoken] = useState(false);

  const nextId = useRef(0);
  const declined = useRef<string[]>([]);
  const answered = useRef(new Set<string>());
  /** This chat has said why it is keeping things simple. */
  const explained = useRef(false);
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);

  const withId = useCallback((m: ChatMessage): ChatMessage => ({ ...m, id: m.id ?? `message_${nextId.current++}` }), []);
  const say = useCallback(
    (...added: ChatMessage[]) => {
      const ready = added.map(withId);
      setMessages((prev) => [...prev, ...ready]);
    },
    [withId]
  );

  const decline = (m: ToldMemory) => {
    declined.current = [...declined.current, m.note, m.quote];
  };

  const settle = (notice: MemoryNotice) => {
    if (notice.state === "declined" || notice.state === "undone") decline(notice.offer.memory);
  };

  /** Returns "unavailable" when only words were sent and the mentor can't answer: the caller can still use them. */
  const send = async (attachments: Attachment[], context: SendContext): Promise<"answered" | "given back" | "unavailable"> => {
    const typed = input.trim();
    const history = messages;
    const mine = withId({ role: "user", text: typed, attachments });
    setInput("");
    setAttachment(null);
    setUnheard(null);
    for (const m of history) {
      if (m.notice?.state === "asking") decline(m.notice.offer.memory);
    }
    setMessages((prev) => [...prev.map((m) => (m.notice ? { ...m, notice: closeOpenQuestion(m.notice) } : m)), mine]);

    // Couldn't take the attachment in: put everything back so nothing is lost.
    const giveBack = (reason: string) => {
      const sorry = withId({ role: "forge", text: reason });
      setMessages((prev) => [...prev.filter((m) => m.id !== mine.id), sorry]);
      setInput(typed);
      setAttachment(attachments.find((a) => a.kind !== "audio") ?? null);
      setUnheard(attachments.find((a) => a.kind === "audio") ?? null);
      return "given back" as const;
    };

    const era = memoryEra();
    setThinking(true);
    try {
      let result: MentorTurnResult;
      try {
        const media: MediaPart[] = await readAttachments(attachments);
        const today = forgeDate();
        result = await converse({
          text: typed,
          media,
          history,
          daySoFar: context.daySoFar,
          evidence: await loadMentorEvidence(lifeDirection, priorities).catch(() => []),
          memories: await loadTold(today).catch(() => []),
          direction: lifeDirection,
          declined: declined.current,
          today,
          name: userName || undefined,
          energy: context.energy,
          personality: context.personality,
          now: context.now,
          planned: context.planned,
        });
      } catch (e) {
        return giveBack(
          e instanceof AttachmentTooLargeError
            ? `that's too big for me to take in. try something under ${MAX_VIDEO_SECONDS} seconds.`
            : "i couldn't open that. try again?"
        );
      }

      if (!result.ok) {
        const { kind } = result.failure;
        const next = afterNoAnswer(kind, { said: explained.current, typed, earlier: said(history), attached: attachments.length > 0 });
        if (next.say && (kind === "code_off" || kind === "daily_limit")) explained.current = true;
        if (next.giveBack) return giveBack(next.say ?? "");
        if (next.say) say({ role: "forge", text: next.say });
        return "unavailable";
      }

      const { heard, day: understood } = result.turn;
      const agreed = context.planned && result.turn.changes.length > 0 ? agree(context.planned, result.turn.changes) : null;
      const reply = withQuestion(result.turn.reply, agreed?.question ?? null);
      attachments.forEach(discardVoiceNote);
      // Nothing is remembered that they can't see being remembered.
      const notice = here.current ? await noticeFor(result.turn, era) : undefined;
      const answer = withId({ role: "forge", text: reply, notice });
      setMessages((prev) => [
        ...prev.map((m) => (m.id === mine.id ? { ...m, text: [typed, heard].filter(Boolean).join("\n") } : m)),
        answer,
      ]);
      setDay(understood);
      if (agreed) setChanges(agreed.changes);
      setMentorHasSpoken(true);
      return "answered";
    } finally {
      setThinking(false);
    }
  };

  /** A tap on the line under a reply. Each question takes one answer. */
  const answer = async (message: ChatMessage, action: NoticeAction) => {
    const { id, notice } = message;
    if (!id || !notice) return;
    const key = `${id}:${notice.state}`;
    if (answered.current.has(key)) return;
    answered.current.add(key);
    const next = await answerNotice(notice, action);
    if (next === notice) {
      answered.current.delete(key);
      return;
    }
    settle(next);
    setMessages((prev) => prev.map((m) => (m.id === id ? { ...m, notice: next } : m)));
  };

  return {
    messages, say, input, setInput, attachment, setAttachment, unheard, day, changes, setChanges, thinking, mentorHasSpoken, send, answer,
  };
}
