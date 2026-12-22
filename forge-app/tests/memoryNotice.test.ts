import { beforeEach, describe, expect, it, vi } from "vitest";

const disk = vi.hoisted(() => ({ map: new Map<string, string>(), broken: false }));
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: async (k: string) => disk.map.get(k) ?? null,
    setItem: async (k: string, v: string) => {
      if (disk.broken) throw new Error("no space");
      disk.map.set(k, v);
    },
  },
}));

import { answerNotice, closeOpenQuestion, noticeFor, noticeText, type MemoryNotice } from "../src/mentor/MemoryNotice";
import { forgetTold, keepOffer, loadTold } from "../src/mentor/ToldMemoryStore";
import type { MemoryOffer, ToldMemory } from "../src/mentor/ToldMemory";

const FAMILY: ToldMemory = { id: "a", kind: "reason", note: "the internship is for your family", quote: "q", toldOn: "2026-12-22" };
const PILLS: ToldMemory = { ...FAMILY, id: "p", kind: "obstacle", note: "your medication makes mornings slow" };
const INTERVIEW: ToldMemory = { ...FAMILY, id: "i", kind: "date", note: "interview", on: "2027-01-09" };
const save = (memory: ToldMemory, replaced?: ToldMemory): MemoryOffer => ({ status: "save", memory, replaced });
const ask: MemoryOffer = { status: "ask", memory: PILLS };
const ids = async () => (await loadTold("2026-12-22")).map((m) => m.id);

beforeEach(() => {
  disk.map.clear();
  disk.broken = false;
});

describe("what the line says", () => {
  it.each<[MemoryNotice, string | null, string[]]>([
    [{ state: "saved", offer: save(FAMILY) }, "i'll remember: the internship is for your family", ["undo"]],
    [{ state: "saved", offer: save(INTERVIEW, { ...INTERVIEW, on: "2027-01-05" }) }, "i'll remember: interview on jan 9 (was jan 5)", ["undo"]],
    [{ state: "asking", offer: ask }, "want me to remember this? your medication makes mornings slow", ["yes", "no"]],
    [{ state: "undone", offer: save(FAMILY) }, "forgotten.", []],
    [{ state: "declined", offer: ask }, null, []],
    [{ state: "forget_asking", memory: FAMILY }, 'forget "the internship is for your family"?', ["yes", "no"]],
    [{ state: "forget_asking", memory: { ...FAMILY, note: "my own words", quote: "my own words" } }, 'forget "my own words"?', ["yes", "no"]],
    [{ state: "forgotten", memory: FAMILY }, "forgotten.", []],
    [{ state: "kept", memory: FAMILY }, null, []],
    [{ state: "full" }, "my memory is full. tap to make room.", []],
    [{ state: "failed" }, "i couldn't save that.", []],
  ])("%j", (notice, text, actions) => {
    expect(noticeText(notice)).toEqual(text === null ? null : { text, actions });
  });

  it("takes moving on as a no", () => {
    expect(closeOpenQuestion({ state: "asking", offer: ask }).state).toBe("declined");
    expect(closeOpenQuestion({ state: "forget_asking", memory: FAMILY }).state).toBe("kept");
    expect(closeOpenQuestion({ state: "saved", offer: save(FAMILY) }).state).toBe("saved");
  });
});

describe("what the line does", () => {
  it("only says it will remember once it has saved", async () => {
    expect(await noticeFor({ remember: save(FAMILY), forget: null })).toEqual({ state: "saved", offer: save(FAMILY) });
    expect(await ids()).toEqual(["a"]);
    disk.broken = true;
    expect(await noticeFor({ remember: save(PILLS), forget: null })).toEqual({ state: "failed" });
  });

  it("saves nothing when asking, full, or silent", async () => {
    expect((await noticeFor({ remember: ask, forget: null }))?.state).toBe("asking");
    expect(await noticeFor({ remember: { status: "full", memory: FAMILY }, forget: null })).toEqual({ state: "full" });
    expect(await noticeFor({ remember: null, forget: null })).toBeUndefined();
    expect(await ids()).toEqual([]);
  });

  it("keeps on yes, drops on undo, leaves alone on no", async () => {
    const yes = await answerNotice({ state: "asking", offer: ask }, "yes");
    expect(yes.state).toBe("saved");
    expect(await ids()).toEqual(["p"]);
    expect((await answerNotice(yes, "undo")).state).toBe("undone");
    expect(await ids()).toEqual([]);
    expect((await answerNotice({ state: "asking", offer: ask }, "no")).state).toBe("declined");
    expect(await ids()).toEqual([]);
  });

  it("forgets only after yes", async () => {
    await keepOffer(save(FAMILY));
    const asking = (await noticeFor({ remember: null, forget: FAMILY }))!;
    expect(asking.state).toBe("forget_asking");
    expect((await answerNotice(asking, "no")).state).toBe("kept");
    expect(await ids()).toEqual(["a"]);
    expect((await answerNotice(asking, "yes")).state).toBe("forgotten");
    expect(await ids()).toEqual([]);
  });

  it("never claims something that did not happen", async () => {
    await keepOffer(save(FAMILY));
    disk.broken = true;
    expect(await answerNotice({ state: "asking", offer: ask }, "yes")).toEqual({ state: "failed" });
    const saved: MemoryNotice = { state: "saved", offer: save(FAMILY) };
    expect(await answerNotice(saved, "undo")).toBe(saved);
  });

  it("yes then undo leaves a memory deleted meanwhile deleted", async () => {
    await keepOffer(save(FAMILY));
    const asking: MemoryNotice = { state: "asking", offer: { ...ask, replaced: FAMILY } };
    await forgetTold(FAMILY.id);
    await answerNotice(await answerNotice(asking, "yes"), "undo");
    expect(await ids()).toEqual([]);
  });
});
