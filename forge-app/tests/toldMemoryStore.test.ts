import { beforeEach, describe, expect, it, vi } from "vitest";

const disk = vi.hoisted(() => new Map<string, string>());
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: async (k: string) => disk.get(k) ?? null,
    setItem: async (k: string, v: string) => void disk.set(k, v),
    removeItem: async (k: string) => void disk.delete(k),
    multiRemove: async (keys: string[]) => keys.forEach((k) => disk.delete(k)),
    getAllKeys: async () => [...disk.keys()],
  },
}));

import { StorageEngine } from "../src/storage/StorageEngine";
import { resetForge } from "../src/engine/ResetEngine";
import { editTold, forgetAllTold, forgetTold, keepOffer, loadTold, memoryEra, undoOffer } from "../src/mentor/ToldMemoryStore";
import type { MemoryOffer, ToldMemory } from "../src/mentor/ToldMemory";

const KEY = "forge:told_memories";
const TODAY = "2026-12-22";
const memory = (id: string, over: Partial<ToldMemory> = {}): ToldMemory => ({
  id, kind: "reason", note: `note ${id}`, quote: `quote ${id}`, toldOn: "2026-12-20", ...over,
});
const offer = (id: string, replaced?: ToldMemory): MemoryOffer => ({ status: "save", memory: memory(id), replaced });
const ids = async () => (await loadTold(TODAY)).map((m) => m.id);

beforeEach(() => disk.clear());

describe("told memories on the phone", () => {
  it("keeps a memory across loads", async () => {
    await keepOffer(offer("a"));
    expect(await loadTold(TODAY)).toEqual([memory("a")]);
  });

  it("swaps the old one out and back", async () => {
    await keepOffer(offer("old"));
    const swap = offer("new", memory("old"));
    await keepOffer(swap);
    expect(await ids()).toEqual(["new"]);
    await undoOffer(swap);
    expect(await ids()).toEqual(["old"]);
  });

  it("the same tap twice changes nothing more", async () => {
    await keepOffer(offer("old"));
    const swap = offer("new", memory("old"));
    await Promise.all([keepOffer(swap), keepOffer(swap)]);
    expect(await ids()).toEqual(["new"]);
    await Promise.all([undoOffer(swap), undoOffer(swap)]);
    expect(await ids()).toEqual(["old"]);
  });

  it("undo after it was deleted on the page brings nothing back", async () => {
    await keepOffer(offer("old"));
    await keepOffer(offer("b"));
    const swap = offer("new", memory("old"));
    await keepOffer(swap);
    await forgetTold("new");
    await undoOffer(swap);
    expect(await ids()).toEqual(["b"]);
  });

  it("two saves at once both survive", async () => {
    await Promise.all([keepOffer(offer("a")), keepOffer(offer("b"))]);
    expect(await ids()).toEqual(["a", "b"]);
  });

  it("never goes past 60, and still works after refusing", async () => {
    await StorageEngine.saveToldMemories(Array.from({ length: 60 }, (_, i) => memory(`x${i}`)));
    await expect(keepOffer(offer("one too many"))).rejects.toThrow();
    expect(await ids()).toHaveLength(60);
    await forgetTold("x0");
    await keepOffer(offer("now it fits"));
    expect(await ids()).toContain("now it fits");
  });

  it("edits are trimmed, limited and marked", async () => {
    await keepOffer(offer("a"));
    await editTold("a", "   ");
    expect(await loadTold(TODAY)).toEqual([memory("a")]);
    await editTold("a", "  x  ");
    expect(await loadTold(TODAY)).toEqual([memory("a", { note: "x", quote: "x", edited: true })]);
    await editTold("a", "y".repeat(200));
    expect((await loadTold(TODAY))[0].note).toHaveLength(120);
  });

  it("old dates leave by themselves", async () => {
    await StorageEngine.saveToldMemories([memory("gone", { kind: "date", on: "2026-12-14" }), memory("a")]);
    expect(await ids()).toEqual(["a"]);
    expect(disk.get(KEY)).not.toContain("gone");
  });

  it.each(["{oops", "5", "null", '[{"id":1}]', '[{"id":"a","kind":"date","note":"n","quote":"q","toldOn":"2026-12-20","on":"soon"}]'])(
    "damaged storage is an empty memory: %s",
    async (data) => {
      disk.set(KEY, data);
      expect(await ids()).toEqual([]);
    }
  );

  it("can forget everything, and reset clears it too", async () => {
    await keepOffer(offer("a"));
    await forgetAllTold();
    expect(await ids()).toEqual([]);
    await keepOffer(offer("a"));
    await StorageEngine.clearAll();
    expect(await ids()).toEqual([]);
  });

  it("undo only puts back what saving really took out", async () => {
    await keepOffer(offer("old"));
    await forgetTold("old");
    const swap = offer("new", memory("old"));
    expect(await keepOffer(swap)).toBeUndefined();

    await keepOffer(offer("b"));
    await editTold("b", "fixed");
    expect(await keepOffer(offer("c", memory("b")))).toMatchObject({ id: "b", note: "fixed" });
  });

  it("undo does not bring back one that was itself undone", async () => {
    await keepOffer(offer("first"));
    const swap = offer("second", memory("first"));
    await keepOffer(swap);
    await undoOffer(offer("first"));
    await undoOffer(swap);
    expect(await ids()).toEqual([]);
  });

  it("a reply that lands after a reset saves nothing", async () => {
    const era = memoryEra();
    await Promise.allSettled([keepOffer(offer("before")), resetForge()]);
    await expect(keepOffer(offer("late"), era)).rejects.toThrow();
    expect(await ids()).toEqual([]);
    await keepOffer(offer("fresh"), memoryEra());
    expect(await ids()).toEqual(["fresh"]);
  });
});
