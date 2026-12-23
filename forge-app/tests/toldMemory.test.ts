import { describe, expect, it } from "vitest";
import {
  clearsOn,
  considerMemory,
  describeMemory,
  dropExpired,
  groupMemories,
  memoryLines,
  resolveForget,
  soundsLikeDanger,
  soundsUnwell,
  type MemoryContext,
  type ToldMemory,
} from "../src/mentor/ToldMemory";

const SAID = "i want this internship so my family can stop worrying";
const ctx = (over: Partial<MemoryContext> = {}): MemoryContext => ({
  saved: [], typed: SAID, heard: "", saidBefore: [], direction: null, declined: [],
  today: "2026-12-22", newId: "new", ...over,
});
const raw = (over = {}) => ({
  kind: "reason", note: "the internship is for your family", quote: SAID,
  on: null, replaces: null, sensitive: false, ...over,
});
const saved = (over: Partial<ToldMemory> = {}): ToldMemory => ({
  id: "a", kind: "reason", note: "the internship is for your family", quote: "my family", toldOn: "2026-12-20", ...over,
});
/** The user says `words`, and the AI quotes them exactly. */
const said = (words: string, over = {}, context: Partial<MemoryContext> = {}) =>
  considerMemory(raw({ quote: words, ...over }), ctx({ typed: words, ...context }));

describe("only what they said", () => {
  it("saves a reason in the user's own words", () => {
    expect(considerMemory(raw(), ctx())).toEqual({
      status: "save",
      memory: { id: "new", kind: "reason", note: "the internship is for your family", quote: SAID, toldOn: "2026-12-22" },
    });
  });

  it("refuses words the user never said", () => {
    expect(considerMemory(raw({ quote: "my father lost his job" }), ctx())).toBeNull();
  });

  it("ignores case, punctuation and spacing in the quote", () => {
    const quote = "I want this internship,  so my family can stop worrying!";
    expect(considerMemory(raw({ quote }), ctx())?.status).toBe("save");
  });

  it("accepts a short quote only as a whole answer", () => {
    expect(said("my family", { note: "your family" })?.status).toBe("save");
    expect(considerMemory(raw({ quote: "internship so" }), ctx())).toBeNull();
  });

  it("reads a voice note's transcript", () => {
    expect(considerMemory(raw(), ctx({ typed: "", heard: SAID }))?.status).toBe("save");
  });

  it("does not take a quote from an earlier message", () => {
    expect(considerMemory(raw(), ctx({ typed: "okay", saidBefore: [SAID] }))).toBeNull();
  });

  it('lets "remember that" point at an earlier message', () => {
    expect(considerMemory(raw(), ctx({ typed: "remember that", saidBefore: [SAID] }))?.status).toBe("save");
  });

  it.each(["don't remember that", "please don't save this", "do not keep that", "dont remember this"])("saves nothing after %s", (no) => {
    expect(considerMemory(raw(), ctx({ typed: `${SAID}. ${no}` }))).toBeNull();
  });

  it("keeps the other kind for things they asked to be remembered", () => {
    expect(considerMemory(raw({ kind: "other" }), ctx())).toBeNull();
    expect(considerMemory(raw({ kind: "other" }), ctx({ typed: `remember that ${SAID}` }))?.status).toBe("save");
  });
});

describe("the short version stays true to what was said", () => {
  it("says who it is about when the short version leaves it out", () => {
    const offer = said("i study better with my phone in another room", { kind: "helps", note: "study better with your phone in another room" });
    expect(offer?.memory.note).toBe("you study better with your phone in another room");
  });

  it("falls back to the quote when the note adds something", () => {
    expect(considerMemory(raw({ note: "the internship is for your sick father" }), ctx())?.memory.note).toBe(SAID);
    expect(said("i gym with 2 friends", { kind: "helps", note: "you gym with 3 friends" })?.memory.note).toBe("i gym with 2 friends");
  });

  it("falls back to the whole sentence when the meaning flips", () => {
    const typed = "honestly the gym doesn't help me relax";
    for (const note of ["the gym helps you relax", "the gym helps you sleep"]) {
      const offer = considerMemory(raw({ kind: "helps", quote: "help me relax", note }), ctx({ typed }));
      expect(offer?.memory.note).toBe(typed);
    }
  });

  it("keeps a negative that was really said, with or without the apostrophe", () => {
    expect(said("i cant focus at home", { kind: "obstacle", note: "you can't focus at home" })?.memory.note).toBe("you can't focus at home");
  });

  it("keeps hinglish and hindi in the user's words", () => {
    for (const words of ["raat ko phone chalata hoon", "रात को फ़ोन चलाता हूँ"]) {
      expect(said(words, { kind: "obstacle", note: "you use your phone at night" })?.memory.note).toBe(words);
    }
  });

  it("puts their exact words in quotes, so it never sounds like forge talking about itself", () => {
    const words = "gym works better for me with arjun";
    expect(describeMemory(said(words, { kind: "helps", note: "you love arjun's gym" })!.memory)).toBe(`"${words}"`);
    expect(describeMemory(saved())).toBe("the internship is for your family");
  });

  it("lets the note say that something helps or matters", () => {
    expect(said("gym is better with arjun", { kind: "helps", note: "going with arjun helps with gym" }, { typed: "gym is better with arjun", saidBefore: ["i go daily"] })?.memory.note).toBe("going with arjun helps with gym");
  });

  it("accepts words from the saved direction", () => {
    const note = "being interview ready is for your family";
    expect(said("my family", { note }, { direction: "interview ready" })?.memory.note).toBe(note);
  });

  it("is one line of limited length", () => {
    expect(considerMemory(raw({ note: "the internship\nis for your family" }), ctx())?.memory.note).toBe("the internship is for your family");
    const long = "i want this because " + "really ".repeat(30) + "matters";
    const note = said(long, { note: "you love it" })!.memory.note;
    expect(note.length).toBeLessThanOrEqual(120);
    expect(note.endsWith("really")).toBe(true);
  });
});

describe("dates", () => {
  const interview = (on: unknown, note = "interview", saves: ToldMemory[] = [], replaces: string | null = null) =>
    said("my interview is on friday", { kind: "date", note, on, replaces }, { saved: saves });

  it("needs a real date within a year", () => {
    expect(interview("2026-12-25")?.memory.on).toBe("2026-12-25");
    for (const on of ["2026-02-30", "2027-02-30", "2026-12-21", "2028-01-01", "friday", null]) expect(interview(on)).toBeNull();
  });

  it("keeps the day out of the note", () => {
    expect(describeMemory(interview("2026-12-25", "your interview is on friday")!.memory)).toBe("your interview on dec 25");
    expect(describeMemory(interview("2026-12-25", "your big google interview")!.memory)).toBe("your interview on dec 25");
  });

  it("replaces an old memory", () => {
    const old = saved({ kind: "date", note: "interview", on: "2027-01-05" });
    const offer = interview("2027-01-09", "interview", [old], "m1");
    expect(offer?.replaced?.id).toBe("a");
  });

  it("describes them, and clears them a week after", () => {
    const m = saved({ kind: "date", note: "interview", on: "2027-01-09" });
    expect(describeMemory(m)).toBe("interview on jan 9");
    expect(clearsOn(m)).toBe("2027-01-16");
    expect(clearsOn(saved())).toBeNull();
    expect(dropExpired([m, saved()], "2027-01-16")).toHaveLength(2);
    expect(dropExpired([m, saved()], "2027-01-17")).toEqual([saved()]);
  });
});

describe("what is already known, refused or full", () => {
  it("treats an unknown replaces as new", () => {
    const offer = considerMemory(raw({ replaces: "m9" }), ctx());
    expect(offer?.status).toBe("save");
    expect(offer?.replaced).toBeUndefined();
  });

  it("stays silent about what it already knows", () => {
    expect(considerMemory(raw(), ctx({ saved: [saved()] }))).toBeNull();
    expect(considerMemory(raw({ replaces: "m1" }), ctx({ saved: [saved()] }))).toBeNull();
  });

  it("never offers again what was declined, even in other words", () => {
    expect(considerMemory(raw(), ctx({ declined: ["the internship is for your family"] }))).toBeNull();
    expect(considerMemory(raw({ note: "your family can stop worrying" }), ctx({ declined: [SAID] }))).toBeNull();
  });

  it("says when it is full, but can still correct something", () => {
    const many = Array.from({ length: 60 }, (_, i) => saved({ id: `x${i}`, note: `thing ${i}` }));
    expect(considerMemory(raw(), ctx({ saved: many }))?.status).toBe("full");
    expect(considerMemory(raw({ replaces: "m3" }), ctx({ saved: many }))?.status).toBe("save");
  });
});

describe("sensitive things", () => {
  const PILLS = "my medication makes mornings slow";
  const about = { kind: "obstacle", note: "your medication makes mornings slow" };

  it("asks first when the AI says so, or when its own list does", () => {
    expect(considerMemory(raw({ sensitive: true }), ctx())?.status).toBe("ask");
    expect(said(PILLS, about)?.status).toBe("ask");
  });

  it('takes "remember that" as the yes', () => {
    expect(considerMemory(raw({ ...about, quote: PILLS }), ctx({ typed: `${PILLS}, remember that` }))?.status).toBe("save");
  });

  it.each([SAID, "i want to become a doctor", "i study better with music"])("does not ask about: %s", (words) => {
    expect(said(words, { note: words })?.status).toBe("save");
  });

  it.each(["i want to hurt myself", "i want to hurt myself, remember that", "sometimes i want to die", "marna chahta hoon yaar"])("never keeps danger: %s", (words) => {
    expect(said(words, { kind: "obstacle", note: words, sensitive: true })).toBeNull();
  });
});

describe("the edges", () => {
  it("survives nonsense", () => {
    for (const x of [null, "x", [], 7, { kind: "secret" }, raw({ note: "" }), raw({ note: 4 }), raw({ quote: "" })]) {
      expect(considerMemory(x, ctx())).toBeNull();
    }
  });

  it("finds what to forget", () => {
    expect(resolveForget("m1", [saved()])?.id).toBe("a");
    for (const x of ["m2", "m0", "a", "", null, {}]) expect(resolveForget(x, [saved()])).toBeNull();
  });

  it("writes lines for the AI", () => {
    expect(memoryLines([saved()])).toEqual(["m1 | reason | the internship is for your family | told you dec 20"]);
  });
});

describe("the page", () => {
  it("groups in a steady order and leaves out empty groups", () => {
    const list = [
      saved({ id: "o", kind: "other" }),
      saved({ id: "late", kind: "date", on: "2027-02-01" }),
      saved({ id: "soon", kind: "date", on: "2027-01-09" }),
      saved({ id: "old", toldOn: "2026-12-01" }),
      saved({ id: "new", toldOn: "2026-12-20" }),
      saved({ id: "h", kind: "helps" }),
    ];
    expect(groupMemories(list).map((g) => [g.title, g.items.map((m) => m.id)])).toEqual([
      ["why it matters", ["new", "old"]],
      ["what helps", ["h"]],
      ["big dates", ["soon", "late"]],
      ["also", ["o"]],
    ]);
  });
});

describe("someone in danger is always recognised", () => {
  it.each([
    "i don't want to live anymore", "i don't want to be alive", "i want to end it all", "there's no reason to live",
    "they'd be better off without me", "i'd be better off dead", "i feel like dying", "i wish i was dead", "kms", "i overdosed last year",
    "i've been cutting again", "i was raped", "mar jana chahta hoon", "jeena nahi chahta", "marne ka mann karta hai", "मैं मरना चाहता हूँ",
  ])("%s", (words) => {
    expect(soundsLikeDanger(words)).toBe(true);
    expect(said(words)).toBeNull();
  });

  it.each(["i'm dying to see that film", "been cutting carbs", "the deadline is killing me", "i want to live in goa"])("not %s", (words) => {
    expect(soundsLikeDanger(words)).toBe(false);
  });

  it("never saves the rest of a message that had it", () => {
    const before = "i want to kill myself. mornings are the worst part";
    const quote = "mornings are the worst part";
    expect(considerMemory(raw({ note: quote, quote }), ctx({ typed: "remember that", saidBefore: [before] }))).toBeNull();
  });
});

describe("saying no is always a no", () => {
  const meds = "my medication makes mornings slow";
  it.each([
    "you don't have to remember that", "no need to remember this", "can you not remember this", "i don't want you to remember this but it's true",
    "please forget i said that", "isko yaad mat rakhna", "dont ever save this", "i don't want this saved", "you needn't note that down",
  ])("%s", (no) => {
    expect(considerMemory(raw({ kind: "obstacle", note: "your medication makes mornings slow", quote: meds }), ctx({ typed: `${meds}. ${no}` }))).toBeNull();
  });

  it.each(["i never keep my phone away at night", "i don't keep promises to myself", "i never save money for anything"])("but not %s", (words) => {
    expect(said(words, { kind: "obstacle" })?.memory.note).toBe(words);
  });
});

describe("only a request to forge skips the question", () => {
  it.each([
    "i remember that my husband cheated on me and i still can't focus", "i can't remember this stuff since my depression came back",
    "i remember this one time my therapist told me to walk", "remember that time my husband cheated on me",
  ])("asks after: %s", (words) => {
    expect(said(words, { sensitive: true })?.status).toBe("ask");
  });

  it.each(["remember that", "yes, remember that", "actually remember that", "can you remember this please", "i want you to remember that", "isko yaad rakhna"])(
    "saves after: %s",
    (words) => {
      const quote = "my medication makes mornings slow";
      const memory = raw({ note: "your medication makes mornings slow", quote, sensitive: true });
      expect(considerMemory(memory, ctx({ typed: words, saidBefore: [quote] }))?.status).toBe("save");
      // Even if they had not answered, or undid it: now they are asking.
      expect(considerMemory(memory, ctx({ typed: words, saidBefore: [quote], declined: [quote] }))?.status).toBe("save");
    }
  );
});

describe("the meaning never flips", () => {
  it.each([
    ["gym se mujhe help nhi milti", "gym helps you"], ["gym helps me nai yaar", "the gym helps you"],
    ["the gym stopped helping me", "the gym helps you"], ["the gym hardly helps me", "the gym helps you"],
    ["the gym no longer helps me", "the gym helps you"],
    ["the gym doesn't help me but running does", "running doesn't help you but the gym does"],
    ["my brother failed jee twice", "you failed jee twice"],
  ])("%s", (words, note) => {
    expect(said(words, { note })?.memory.note).toBe(words);
  });

  it("saves nothing rather than cutting off the part that turns it around", () => {
    const words = `the gym ${"in the early morning before college ".repeat(4)}does not help me`;
    expect(said(words, { note: "the gym helps you" })).toBeNull();
  });
});

describe("feeling unwell", () => {
  it.each([
    "my meds make me slow", "i'm really sick", "i got bukhar", "bad cramps today", "my back hurts", "my grandmother died", "i have a fever", "my depression is back", "i'm in a lot of pain",
  ])("%s", (words) => expect(soundsUnwell(words)).toBe(true));

  it.each([
    "study medicine 2 hours, gym at 6", "medical entrance exam prep", "health class at 4", "my phone died", "no pain no gain", "i'm sick of dsa", "hospital rotation at 9",
  ])("not %s", (words) => expect(soundsUnwell(words)).toBe(false));
});

it.each(["my meds make me slow", "my mom has cancer and i worry", "my insomnia ruins mornings", "my parents fight every night"])("asks about: %s", (words) => {
  expect(said(words)?.status).toBe("ask");
});

it("only takes real dates out of a note", () => {
  expect(said("i run a marathon 21 km on december 25", { kind: "date", note: "marathon 21 km", on: "2026-12-25" })?.memory.note).toBe("marathon 21 km");
  expect(describeMemory(said("i have an interview on friday", { kind: "date", note: "i have an interview", on: "2026-12-25" })!.memory)).toBe('"i have an interview" on dec 25');
});
