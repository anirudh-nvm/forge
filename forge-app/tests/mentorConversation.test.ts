import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@react-native-async-storage/async-storage", () => ({
  default: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} },
}));

import { AIClient } from "../src/ai/AIClient";
import { buildGeminiBody, GeminiProvider } from "../src/ai/providers/GeminiProvider";
import { OpenAIProvider } from "../src/ai/providers/OpenAIProvider";
import {
  createMentorConversationService,
  keepSupportedClaims,
  parseMentorTurn,
  type MentorTurnInput,
} from "../src/ai/services/MentorConversationService";
import { buildMentorConversationPrompt } from "../src/ai/prompts/MentorConversationPrompt";
import { buildMentorEvidence, type EvidenceInput } from "../src/mentor/MentorEvidence";
import { generatePlan } from "../src/brain/Brain";
import { memoryLines, type ToldMemory } from "../src/mentor/ToldMemory";
import type { Commitment } from "../src/types/commitment";
import type { PastDay } from "../src/learning/TimingLearning";

const AUDIO = { mimeType: "audio/mp4", data: "AAAA" };
const PHOTO = { mimeType: "image/jpeg", data: "BBBB" };

function turnInput(over: Partial<MentorTurnInput> = {}): MentorTurnInput {
  return {
    text: "",
    media: [],
    history: [],
    daySoFar: "",
    evidence: [],
    personality: "mentor",
    now: new Date(2026, 11, 22, 9),
    memories: [],
    direction: null,
    declined: [],
    today: "2026-12-22",
    ...over,
  };
}

function answer(text: string, status = 200): Response {
  return new Response(
    status === 200 ? JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }) : text,
    { status }
  );
}

afterEach(() => vi.unstubAllGlobals());

describe("gemini requests", () => {
  it("never sends a system role, which gemini refuses", () => {
    const body = buildGeminiBody([
      { role: "system", content: "be forge" },
      { role: "user", content: "hi" },
      { role: "assistant", content: "hey" },
    ]);
    expect(body.systemInstruction?.parts[0].text).toBe("be forge");
    expect(body.contents.map((c) => c.role)).toEqual(["user", "model"]);
  });

  it("sends attachments alongside the words", () => {
    const body = buildGeminiBody([{ role: "user", content: "look", media: [PHOTO] }]);
    expect(body.contents[0].parts).toEqual([{ inlineData: PHOTO }, { text: "look" }]);
  });

  it("keeps the key out of the address and asks the quicker model first when someone is waiting", async () => {
    const fetchMock = vi.fn(async (..._args: [string, RequestInit]) => answer("ok"));
    vi.stubGlobal("fetch", fetchMock);
    await new GeminiProvider({ apiKey: "secret" }).chat({ messages: [{ role: "user", content: "hi" }], fast: true });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain("gemini-flash-lite-latest");
    expect(url).not.toContain("secret");
    expect((init.headers as Record<string, string>)["x-goog-api-key"]).toBe("secret");
  });

  it("asks the other model when the first is overloaded, but not when the request itself is wrong", async () => {
    const busyThenOk = vi.fn().mockResolvedValueOnce(answer("busy", 503)).mockResolvedValueOnce(answer("hello"));
    vi.stubGlobal("fetch", busyThenOk);
    const provider = new GeminiProvider({ apiKey: "k" });
    const result = await provider.chat({ messages: [{ role: "user", content: "hi" }] });
    expect(result.content).toBe("hello");
    expect(result.model).toBe("gemini-flash-lite-latest");

    const wrong = vi.fn().mockResolvedValue(answer("bad", 400));
    vi.stubGlobal("fetch", wrong);
    await expect(provider.chat({ messages: [{ role: "user", content: "hi" }] })).rejects.toThrow("400");
    expect(wrong).toHaveBeenCalledTimes(1);
  });

  it("asks once more when everything is busy for a moment and someone is waiting", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(answer("busy", 503))
      .mockResolvedValueOnce(answer("busy", 503))
      .mockResolvedValueOnce(answer("here now"));
    vi.stubGlobal("fetch", fetchMock);
    const result = await new GeminiProvider({ apiKey: "k" }).chat({ messages: [{ role: "user", content: "hi" }], fast: true });
    expect(result.content).toBe("here now");
  });

  it("never answers a new photo from the cache of an old one", async () => {
    const fetchMock = vi.fn(async () => answer("ok"));
    vi.stubGlobal("fetch", fetchMock);
    const client = new AIClient(new GeminiProvider({ apiKey: "k" }));
    await client.chat({ messages: [{ role: "user", content: "this?", media: [PHOTO] }] });
    await client.chat({ messages: [{ role: "user", content: "this?", media: [{ ...PHOTO, data: "CCCC" }] }] });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("says so when the provider can't read attachments", async () => {
    await expect(
      new OpenAIProvider({ apiKey: "k" }).chat({ messages: [{ role: "user", content: "", media: [AUDIO] }] })
    ).rejects.toThrow("can't read attachments");
  });
});

describe("what the mentor is allowed to say", () => {
  const evidence = ["gym: kept 2 of 7 times in the last four weeks; evening 1 of 6, morning 1 of 1."];

  it("keeps counts that are in the evidence", () => {
    expect(keepSupportedClaims("you kept gym 2 of 7 times. why the evening again?", evidence)).toBe(
      "you kept gym 2 of 7 times. why the evening again?"
    );
    expect(keepSupportedClaims("evening gym is 1 out of 6.", evidence)).toBe("evening gym is 1 out of 6.");
  });

  it("drops a sentence with a made-up count and keeps the rest", () => {
    expect(keepSupportedClaims("you kept gym 9 of 10 times. want to try mornings?", evidence)).toBe("want to try mornings?");
    expect(keepSupportedClaims("you finish 80% of these. nice.", evidence)).toBe("nice.");
  });

  it("does not mix numbers from different facts", () => {
    expect(keepSupportedClaims("you kept gym 2 of 9 times.", ["gym: kept 2 of 7", "dsa: kept 4 of 9"])).toBe("");
  });

  // Both of these came from the real model, with nothing behind them.
  it("drops invented history told in words", () => {
    expect(keepSupportedClaims("you said that yesterday too. what is the real reason you want to wait?", ["yesterday: gym not kept."])).toBe(
      "what is the real reason you want to wait?"
    );
    expect(
      keepSupportedClaims("you tried to fit that 2-hour block in the evening twice last week and skipped it both times. what if we cut it to 1 hour?", [
        "gym at 6pm and 2 hours of dsa",
      ])
    ).toBe("what if we cut it to 1 hour?");
    expect(keepSupportedClaims("you skipped reading six out of seven times.", evidence)).toBe("");
  });

  it("can repeat what the user just said about themselves", () => {
    const said = ["i keep skipping gym in the evening though"];
    expect(keepSupportedClaims("you keep skipping gym. why?", said)).toBe("you keep skipping gym. why?");
  });

  it("can mention yesterday when yesterday is known", () => {
    expect(keepSupportedClaims("you missed gym yesterday.", ["yesterday: gym not kept (too tired)."])).toBe("you missed gym yesterday.");
  });

  it("leaves times and lengths alone", () => {
    expect(keepSupportedClaims("how about 7am, for 45 minutes?", [])).toBe("how about 7am, for 45 minutes?");
  });

  it("only believes a sense it had: no sights from a voice note, no speech from a photo", () => {
    const raw = { heard: "gym at six", seen: "a timetable", reply: "okay.", day: "gym at 6pm" };
    expect(parseMentorTurn(raw, turnInput({ media: [AUDIO] }))).toMatchObject({ heard: "gym at six", seen: "" });
    expect(parseMentorTurn(raw, turnInput({ media: [PHOTO] }))).toMatchObject({ heard: "", seen: "a timetable" });
  });

  it("treats an empty or malformed answer as no answer", () => {
    expect(parseMentorTurn({ reply: "" }, turnInput())).toBeNull();
    expect(parseMentorTurn("hi", turnInput())).toBeNull();
  });
});

describe("a turn with the mentor", () => {
  it("passes the evidence, the day so far and the recording", async () => {
    const fetchMock = vi.fn(async (..._args: [string, RequestInit]) =>
      answer(JSON.stringify({ heard: "gym at six", seen: "", reply: "evening again?", day: "gym at 6pm" }))
    );
    vi.stubGlobal("fetch", fetchMock);
    const service = createMentorConversationService(new AIClient(new GeminiProvider({ apiKey: "k" })));
    const result = await service.respond(turnInput({ media: [AUDIO], daySoFar: "college 9am to 5pm", evidence: ["gym: kept 2 of 7"] }));
    expect(result).toEqual({ ok: true, turn: { heard: "gym at six", seen: "", reply: "evening again?", day: "gym at 6pm", remember: null, changes: [], forget: null } });
    const sent = fetchMock.mock.calls[0][1].body as string;
    expect(sent).toContain("gym: kept 2 of 7");
    expect(sent).toContain("college 9am to 5pm");
    expect(sent).toContain("AAAA");
  });

  it("reports failure instead of pretending to have listened", async () => {
    const service = createMentorConversationService(new AIClient(new GeminiProvider()));
    const result = await service.respond(turnInput({ media: [AUDIO] }));
    expect(result).toMatchObject({ ok: false, failure: { kind: "unconfigured" } });
  });

  it("speaks in the way the user chose", () => {
    const ctx = { ...turnInput({ text: "hi" }), attached: [] };
    expect(buildMentorConversationPrompt({ ...ctx, personality: "quiet" }).system).toContain("quiet mentor");
    expect(buildMentorConversationPrompt({ ...ctx, personality: "mentor" }).system).toContain("real mentor");
  });
});

describe("what it remembers", () => {
  const SAID = "i want this internship so my family can stop worrying";
  const FAMILY: ToldMemory = {
    id: "a", kind: "reason", note: "the internship is for your family", quote: SAID, toldOn: "2026-12-20",
  };
  const remember = {
    kind: "reason", note: "the internship is for your family", quote: SAID, on: null, replaces: null, sensitive: false,
  };
  const prompt = (over: Partial<MentorTurnInput> = {}) =>
    buildMentorConversationPrompt({ ...turnInput({ text: "hi", ...over }), attached: [] }).user;

  it("tells the mentor what it knows, and today's date", () => {
    const user = prompt({ memories: [FAMILY] });
    expect(user).toContain(memoryLines([FAMILY])[0]);
    expect(user).toContain("Tuesday, December 22, 2026");
  });

  it("says plainly when it knows nothing yet", () => {
    expect(prompt()).toContain("what they have told you before:\n- nothing yet.");
  });

  it("keeps the record out of it when they are unwell or grieving", () => {
    const evidence = ["gym: kept 1 of 7 times in the last four weeks."];
    const reply = "that sounds heavy. you missed gym 6 times in the last four weeks. what would feel kind today?";
    const kind = "that sounds heavy. what would feel kind today?";
    for (const text of ["my medication makes me slow", "i'm sick today", "my back hurts", "my grandfather passed away"]) {
      expect(prompt({ text, evidence })).not.toContain("1 of 7");
      expect(parseMentorTurn({ reply }, turnInput({ text, evidence }))?.reply).toBe(kind);
    }
    // Spoken, so only known once the reply is back.
    expect(parseMentorTurn({ reply, heard: "my medication makes me slow" }, turnInput({ text: "", evidence }))?.reply).toBe(kind);
    // Said a moment ago in the same chat.
    const history = [{ role: "user" as const, text: "my medication makes me slow" }];
    expect(prompt({ text: "so i'll skip gym", evidence, history })).not.toContain("1 of 7");
    expect(prompt({ text: "i'll do gym tomorrow, not in the mood", evidence })).toContain("1 of 7");
  });

  it("stays careful for the rest of the chat once someone was in danger", () => {
    const evidence = ["gym: kept 2 of 7 times in the last four weeks."];
    const history = [{ role: "user" as const, text: "i don't want to live anymore" }];
    expect(prompt({ text: "i don't want to live anymore", evidence })).not.toContain("2 of 7");
    expect(prompt({ text: "yeah", evidence, history })).not.toContain("2 of 7");
    const care = "you didn't do anything wrong by telling me. you said you don't want to be here, and i believe you.";
    expect(parseMentorTurn({ reply: care }, turnInput({ text: "yeah", history }))?.reply).toBe(care);
  });

  it("can hold them to what they said they would do", () => {
    const history = [{ role: "user" as const, text: "gym at 6pm and dsa for 2 hours" }];
    for (const reply of ["you said you'd hit the gym at 6pm.", "you said you're doing dsa.", "you told me you'll go to the gym."]) {
      expect(parseMentorTurn({ reply }, turnInput({ text: "hmm", history }))?.reply).toBe(reply);
    }
    expect(parseMentorTurn({ reply: "you said you'd go running." }, turnInput({ text: "hmm", history }))?.reply).not.toContain("running");
  });

  it("leaves care untouched when someone is hurting", () => {
    const care = "i hear how much you're hurting, and i'm really glad you told me. please call someone you trust now.";
    expect(parseMentorTurn({ reply: care }, turnInput({ text: "i want to hurt myself" }))?.reply).toBe(care);
    expect(parseMentorTurn({ reply: care }, turnInput({ text: "i can't do this anymore" }))?.reply).toBe(care);
    const words = "you've said you feel trapped lately. please call someone you trust now.";
    expect(parseMentorTurn({ reply: words }, turnInput({ text: "i want to die" }))?.reply).toBe(words);
  });

  it("never says it saved or forgot something, which only the app knows", () => {
    const say = (reply: string) => parseMentorTurn({ reply }, turnInput({ text: "remember that" }))?.reply;
    expect(say("got it, i've got that saved. what's first today?")).toBe("what's first today?");
    expect(say("i'll remember that. what's first today?")).toBe("what's first today?");
    expect(say("i've forgotten it. what's first today?")).toBe("what's first today?");
    expect(say("i'll save you a question. do you remember why you started?")).toContain("do you remember why you started?");
    expect(say("i'll remember that.")).toBe("okay.");
  });

  it('points "remember that" at what they said just before', () => {
    const history = [
      { role: "user" as const, text: "i work best with my phone away" },
      { role: "forge" as const, text: "good trick." },
    ];
    const pointer = 'they mean this, which they said before: "i work best with my phone away"';
    expect(prompt({ text: "remember that", history })).toContain(pointer);
    expect(prompt({ text: "please remember this!", history })).toContain(pointer);
    expect(prompt({ text: "remember that i hate mornings", history })).not.toContain("they mean this");
    expect(prompt({ text: "don't remember that", history })).not.toContain("they mean this");
    expect(prompt({ text: "remember that" })).not.toContain("they mean this");
  });

  it("turns a suggestion into an offer", () => {
    const turn = parseMentorTurn({ reply: "that's a real reason.", remember }, turnInput({ text: SAID }));
    expect(turn?.remember?.status).toBe("save");
    expect(turn?.remember?.memory.toldOn).toBe("2026-12-22");
    expect(turn?.forget).toBeNull();
  });

  it("a bad suggestion never costs the reply", () => {
    const turn = parseMentorTurn({ reply: "okay.", remember: 7, forget: {} }, turnInput({ text: SAID }));
    expect(turn).toMatchObject({ reply: "okay.", remember: null, forget: null });
  });

  it("never remembers from a photo", () => {
    const turn = parseMentorTurn({ reply: "nice.", heard: SAID, seen: SAID, remember }, turnInput({ media: [PHOTO] }));
    expect(turn?.remember).toBeNull();
  });

  it("does not remember and forget in one turn", () => {
    const turn = parseMentorTurn({ reply: "okay.", remember, forget: "m1" }, turnInput({ text: SAID, memories: [{ ...FAMILY, note: "x" }] }));
    expect(turn?.forget?.id).toBe("a");
    expect(turn?.remember).toBeNull();
  });

  it("can quote a memory back, but not change it", () => {
    const say = (reply: string) =>
      parseMentorTurn({ reply: `${reply} what now?` }, turnInput({ text: "skip dsa", memories: [FAMILY] }))?.reply;
    for (const ok of [
      "you said the internship is for your family.",
      "you said the internship matters because of your family.",
      "you told me you want your family to stop worrying, so why skip dsa?",
    ]) {
      expect(say(ok)).toBe(`${ok} what now?`);
    }
    expect(say("you said the internship is for your brother.")).toBe("what now?");
    expect(say("you told me your family needs money.")).toBe("what now?");
  });
});

describe("mentor evidence", () => {
  const gym = (startTime: string, outcome: Commitment["outcome"], over: Partial<Commitment> = {}): Commitment => ({
    id: "gym",
    title: "Gym",
    startTime,
    endTime: "11:00 PM",
    completed: true,
    locked: false,
    priority: "medium",
    outcome,
    ...over,
  });
  const day = (date: string, ...commitments: Commitment[]) => ({ date, plan: { commitments } }) as unknown as PastDay;
  const input = (over: Partial<EvidenceInput> = {}): EvidenceInput => ({
    days: [
      day("2026-12-18", gym("7:00 AM", "completed")),
      day("2026-12-19", gym("6:00 PM", "notCompleted", { missReason: "too_tired" })),
      day("2026-12-20", gym("6:00 PM", "notCompleted", { missReason: "too_tired" })),
      day("2026-12-21", gym("6:00 PM", "notCompleted", { missReason: "forgot" })),
    ],
    today: "2026-12-22",
    direction: null,
    priorities: [],
    experiments: [],
    memory: {},
    ...over,
  });

  it("counts what happened, when, and why", () => {
    const lines = buildMentorEvidence(input());
    expect(lines).toContain("yesterday: gym not kept (forgot).");
    expect(lines).toContain(
      "gym: kept 1 of 4 times in the last four weeks; morning 1 of 1, evening 0 of 3; reason given most for missing it: too tired."
    );
  });

  it("stays quiet about a subject the user closed", () => {
    const memory = { "consistency:gym": { status: "dismissed" as const } };
    expect(buildMentorEvidence(input({ memory }))).toEqual([]);
  });

  it("says nothing from too few tries, and ignores old days", () => {
    const days = [day("2026-10-01", gym("6:00 PM", "completed")), day("2026-12-15", gym("6:00 PM", "completed"))];
    expect(buildMentorEvidence(input({ days }))).toEqual([]);
  });
});

describe("the day the mentor writes down", () => {
  const titles = async (conversation: string) =>
    (await generatePlan({ conversation, priorities: [], currentTime: new Date(2026, 11, 22, 7) })).todayPlan.commitments
      .filter((c) => !/lunch|dinner|breakfast/i.test(c.title))
      .map((c) => `${(c.label ?? c.title).toLowerCase()} ${c.startTime}-${c.endTime}`);

  it("is understood by the planner on the phone", async () => {
    expect(await titles("college 9am to 5pm, gym at 6pm")).toEqual([
      "college 9:00 AM-5:00 PM",
      expect.stringMatching(/^gym 6:00 PM-/),
    ]);
  });

  it("works for a photographed timetable", async () => {
    const plan = await titles("maths 9am to 10:30am, physics lab 11am to 1pm");
    expect(plan).toEqual([expect.stringMatching(/maths 9:00 AM-10:30 AM/), expect.stringMatching(/physics lab 11:00 AM-1:00 PM/)]);
    expect(await titles("dentist at 4pm, gym at 6pm")).toHaveLength(2);
  });

  it("keeps an evening task in the evening", async () => {
    const plan = await titles("dsa 2 hours in the evening, gym at 6pm");
    expect(plan.find((t) => t.includes("dsa"))).toMatch(/ [7-9]:\d\d PM-/);
  });

  it("does not turn talking about a time into a plan", async () => {
    expect(await titles("i woke up at 7am, gym at 6pm")).toHaveLength(1);
  });
});
