/**
 * What the user told Forge about themselves. The AI may suggest a memory;
 * the code here decides, and keeps only what the user really said.
 */
import { addDays } from "../day/ForgeDay";

export const MEMORY_KINDS = ["reason", "obstacle", "helps", "date", "other"] as const;
export type MemoryKind = (typeof MEMORY_KINDS)[number];

export type ToldMemory = {
  id: string;
  kind: MemoryKind;
  /** Shown to the user and sent to the mentor. */
  note: string;
  /** The user's own words. */
  quote: string;
  /** YYYY-MM-DD, dates only. */
  on?: string;
  toldOn: string;
  /** The user rewrote it. */
  edited?: boolean;
};

export type MemoryOffer = {
  status: "save" | "ask" | "full";
  memory: ToldMemory;
  replaced?: ToldMemory;
};

export type MemoryContext = {
  /** In the order the mentor saw them: m1 is saved[0]. */
  saved: ToldMemory[];
  typed: string;
  heard: string;
  /** The user's earlier messages in this chat. */
  saidBefore: string[];
  direction: string | null;
  /** Notes and quotes the user undid or refused in this chat. */
  declined: string[];
  today: string;
  newId: string;
};

export const MAX_MEMORIES = 60;
export const MAX_NOTE = 120;
export const KEEP_AFTER_DAYS = 7;
const MIN_QUOTE_WORDS = 3;

const plain = (s: string) => s.normalize("NFKC").toLowerCase().replace(/[’‘`]/g, "'");

const REFUSAL = /\b(?:don'?t|do not|never)\s+(?:remember|save|keep|store)\b/;
const REMEMBER = /\bremember (?:that|this)\b|\bdon'?t forget\b/;

/** Only "remember that", with nothing said about what: they mean what they said before. */
export function meansTheLastThing(text: string): boolean {
  const said = plain(text);
  return REMEMBER.test(said) && !REFUSAL.test(said) && wordsOf(said).every((w) => /^(?:please|pls|can|could|you|forge|remember|that|this|ok|okay|yes|and|also|don'?t|forget|for|me)$/.test(w));
}

/** Never kept and never asked about. */
const DANGER =
  /\bsuicid|\bself.?harm|\b(?:kill|hurt|harm|cut)(?:ing)? my ?self\b|\bend(?:ing)? my life\b|\b(?:want|wanna|wanted) (?:to )?die\b|\babus(?:e|ed|es|ing|ive)\b|\b(?:hits?|beats?) me\b|\bmarna chaht[aie]\b|\bkhud ?ko nuksa+n\b/;

export const soundsLikeDanger = (text: string) => DANGER.test(plain(text));

const HEALTH =
  "health|medic(?:al|ation|ations|ine|ines)|pills?|therap(?:y|ist)|(?:my|a) (?:doctor|psychiatrist)(?= (?:said|says|told|gave))|hospital|diagnos\\w*|depress\\w*|anxi\\w*|adhd|panic attacks?|illness|disease|disorder|surgery|pregnan\\w*|addict\\w*|alcohol\\w*|bimar\\w*|dawai";
const UNWELL = new RegExp(
  `\\b(?:${HEALTH}|sick|unwell|fever|flu|migraines?|headache|injur\\w*|pain|painful|hurts|aching|grief|grieving|funeral|passed away|died|bimaar|dard)\\b`
);
/** Not a moment for their record of missed promises. */
export const soundsUnwell = (text: string) => UNWELL.test(plain(text));

/** Ask first. A backstop: the AI also flags what it finds sensitive. */
const SENSITIVE = new RegExp(
  [
    // health
    HEALTH,
    // money
    "debts?|loans?|bankrupt\\w*|can'?t afford|money (?:trouble|problems?)|karz\\w*",
    // relationships and family conflict
    "divorc\\w*|break ?up|broke up|(?:boy|girl)friend|husband|wife|cheated|(?:fight|fights|fighting|argue|argues|arguing) with",
    // religion, politics, sexuality, law
    "religio\\w*|god|pray\\w*|church|mosque|muslim|hindu|christian|politic\\w*|elections?|gay|lesbian|bisexual|queer|transgender|sexual\\w*|sex|arrest\\w*|police|court|lawsuit",
  ]
    .map((part) => `\\b(?:${part})\\b`)
    .join("|")
);

const NEGATED = /\b(?:no|not|never|without|cannot|nahi|nahin|mat|(?:do|does|did|is|are|was|were|has|have|had|ca|could|would|should|wo)n'?t)\b/;
const NEGATION = new RegExp(`^${NEGATED.source}$`);

const FILLER = new Set(
  ("a an the i me my mine myself we us our you your yours yourself it its this that these those they them their he him his she her " +
    "is am are was were be been being have has had do does did can could will would should to of in on at for from with by about as and or but so " +
    "help helps helped work works matter matters because when while if then after before im ive id ill youre youve youd youll its thats").split(" ")
);

const wordsOf = (s: string) => plain(s).match(/[\p{L}\p{M}\p{N}']+/gu)?.map((w) => w.replace(/^'+|'+$/g, "")).filter(Boolean) ?? [];

export function stem(word: string): string {
  if (NEGATION.test(word)) return "not";
  let w = word.replace(/'s$/, "").replace(/'/g, "");
  for (const suffix of ["ing", "ies", "ied", "es", "ed", "s"]) {
    if (w.endsWith(suffix) && w.length - suffix.length >= (suffix === "ing" ? 2 : 3)) {
      w = w.slice(0, -suffix.length);
      break;
    }
  }
  if (/[ye]$/.test(w) && w.length > 3) w = w.slice(0, -1);
  return w.replace(/([bdgklmnprt])\1$/, "$1");
}

const sameWords = (a: string, b: string) => wordsOf(a).map(stem).join(" ") === wordsOf(b).map(stem).join(" ");
const negated = (s: string) => NEGATED.test(plain(s));
const contains = (text: string, quote: string) => ` ${wordsOf(text).join(" ")} `.includes(` ${wordsOf(quote).join(" ")} `);

function isSupported(note: string, sources: string[]): boolean {
  const known = new Set(sources.flatMap(wordsOf).map(stem));
  return wordsOf(note).every((w) => FILLER.has(w.replace(/'/g, "")) || known.has(stem(w)));
}

const oneLine = (s: unknown) => (typeof s === "string" ? s.replace(/\s+/g, " ").trim() : "");

export function trimNote(s: string): string {
  const line = oneLine(s);
  if (line.length <= MAX_NOTE) return line;
  const cut = line.slice(0, MAX_NOTE + 1);
  return cut.slice(0, cut.lastIndexOf(" ") > 0 ? cut.lastIndexOf(" ") : MAX_NOTE).trim();
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MONTH = `(?:${MONTHS.join("|")})[a-z]*`;
const DAY_WORDS = new RegExp(
  `\\s*\\b(?:is |was |moved to )?(?:on |by |this |next |coming )*(?:(?:mon|tues|wednes|thurs|fri|satur|sun)day|tomorrow|today|tonight|${MONTH} \\d{1,2}(?:st|nd|rd|th)?|\\d{1,2}(?:st|nd|rd|th)? (?:of )?${MONTH})\\b`,
  "gi"
);

/** "2027-01-09" is "jan 9". */
export function shortDate(date: string): string {
  const [, month, day] = date.split("-").map(Number);
  return `${MONTHS[month - 1]} ${day}`;
}

function isRealDate(v: unknown): v is string {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const [y, m, d] = v.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  return date.getMonth() === m - 1 && date.getDate() === d;
}

function byPromptId(raw: unknown, saved: ToldMemory[]): ToldMemory | undefined {
  const n = typeof raw === "string" ? /^m([1-9]\d*)$/.exec(raw.trim()) : null;
  return n ? saved[Number(n[1]) - 1] : undefined;
}

/** Is `quote` theirs? Short fragments could mean anything, unless they were the whole answer. */
function reallySaid(quote: string, messages: string[]): string | null {
  const message = messages.find((m) => contains(m, quote));
  if (message === undefined) return null;
  const whole = wordsOf(message).length === wordsOf(quote).length;
  return whole || wordsOf(quote).length >= MIN_QUOTE_WORDS ? message : null;
}

export function considerMemory(raw: unknown, ctx: MemoryContext): MemoryOffer | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const kind = MEMORY_KINDS.find((k) => k === o.kind);
  let note = oneLine(o.note);
  const quote = oneLine(o.quote);
  if (!kind || !note || wordsOf(quote).length === 0) return null;

  const now = [ctx.typed, ctx.heard].filter(Boolean);
  const saidNow = plain(now.join("\n"));
  if (REFUSAL.test(saidNow)) return null;
  if ([saidNow, plain(quote), plain(note)].some((s) => DANGER.test(s))) return null;
  const asked = REMEMBER.test(saidNow);
  if (kind === "other" && !asked) return null;

  const message = reallySaid(quote, asked ? [...now, ...ctx.saidBefore] : now);
  if (message === null) return null;
  const replaced = byPromptId(o.replaces, ctx.saved);

  // The short version may not add to, or turn around, what was said.
  const sources = [...now, ...ctx.saidBefore, ctx.direction ?? "", replaced?.note ?? ""];
  const sentence = message.split(/[.!?\n।]+/).find((s) => contains(s, quote))?.trim() ?? message;
  if (note.length > MAX_NOTE || !isSupported(note, sources)) note = quote;
  if (negated(note) !== negated(sentence)) {
    if (sentence.length > MAX_NOTE) return null;
    note = sentence;
  }

  let on: string | undefined;
  if (kind === "date") {
    if (!isRealDate(o.on) || o.on < ctx.today || o.on > addDays(ctx.today, 365)) return null;
    on = o.on;
    note = oneLine(note.replace(DAY_WORDS, "")).replace(/^my\b/i, "your");
  }
  note = trimNote(note);
  if (!note) return null;

  if (ctx.saved.some((m) => m.on === on && sameWords(m.note, note))) return null;
  if (ctx.declined.some((d) => sameWords(d, note) || sameWords(d, quote))) return null;

  const memory: ToldMemory = { id: ctx.newId, kind, note, quote, toldOn: ctx.today, ...(on ? { on } : {}) };
  const offer = replaced ? { memory, replaced } : { memory };
  if (ctx.saved.length >= MAX_MEMORIES && !replaced) return { status: "full", ...offer };
  const sensitive = o.sensitive === true || SENSITIVE.test(plain(`${note} ${quote}`));
  return { status: sensitive && !asked ? "ask" : "save", ...offer };
}

/** Only finds it. Deleting is always the user's tap. */
export function resolveForget(raw: unknown, saved: ToldMemory[]): ToldMemory | null {
  return byPromptId(raw, saved) ?? null;
}

export function describeMemory(m: ToldMemory): string {
  // Their exact words go in quotes, or "for me" would sound like Forge's own.
  const note = !m.edited && sameWords(m.note, m.quote) ? `"${m.note}"` : m.note;
  return m.on ? `${note} on ${shortDate(m.on)}` : note;
}

/** The last day a date is kept, so Forge can still ask how it went. */
export function clearsOn(m: ToldMemory): string | null {
  return m.on ? addDays(m.on, KEEP_AFTER_DAYS) : null;
}

export function dropExpired(list: ToldMemory[], today: string): ToldMemory[] {
  return list.filter((m) => (clearsOn(m) ?? today) >= today);
}

export function memoryLines(saved: ToldMemory[]): string[] {
  return saved.map((m, i) => `m${i + 1} | ${m.kind} | ${describeMemory(m)} | told you ${shortDate(m.toldOn)}`);
}

/** Storage can hold anything; only believe what looks like a memory. */
export function isToldMemory(v: unknown): v is ToldMemory {
  if (!v || typeof v !== "object") return false;
  const m = v as Record<string, unknown>;
  return (
    [m.id, m.note, m.quote].every((s) => typeof s === "string") &&
    MEMORY_KINDS.some((k) => k === m.kind) &&
    isRealDate(m.toldOn) &&
    (m.on === undefined || isRealDate(m.on))
  );
}

const GROUPS: [MemoryKind, string][] = [
  ["reason", "why it matters"],
  ["obstacle", "what gets in the way"],
  ["helps", "what helps"],
  ["date", "big dates"],
  ["other", "also"],
];

/** Newest first, except dates, which are soonest first. */
export function groupMemories(list: ToldMemory[]): { title: string; items: ToldMemory[] }[] {
  return GROUPS.map(([kind, title]) => ({
    title,
    items: list
      .filter((m) => m.kind === kind)
      .sort((a, b) => (kind === "date" ? (a.on ?? "").localeCompare(b.on ?? "") : b.toldOn.localeCompare(a.toldOn))),
  })).filter((g) => g.items.length > 0);
}
