/** Saving and changing told memories. Every change here follows a user's words or tap. */
import { StorageEngine } from "../storage/StorageEngine";
import { dropExpired, MAX_MEMORIES, trimNote, type MemoryOffer, type ToldMemory } from "./ToldMemory";

let last: Promise<unknown> = Promise.resolve();

/** One at a time, each starting from what is really saved, so no change overwrites another. */
function change(edit: (list: ToldMemory[]) => ToldMemory[]): Promise<ToldMemory[]> {
  const run = last.then(async () => {
    const before = await StorageEngine.loadToldMemories();
    const after = edit(before);
    if (JSON.stringify(after) !== JSON.stringify(before)) await StorageEngine.saveToldMemories(after);
    return after;
  });
  last = run.catch(() => {});
  return run;
}

export function loadTold(today: string): Promise<ToldMemory[]> {
  return change((list) => dropExpired(list, today));
}

export async function keepOffer({ memory, replaced }: MemoryOffer): Promise<void> {
  await change((list) => {
    if (list.some((m) => m.id === memory.id)) return list;
    const kept = list.filter((m) => m.id !== replaced?.id);
    if (kept.length >= MAX_MEMORIES) throw new Error("memory is full");
    return [...kept, memory];
  });
}

export async function undoOffer({ memory, replaced }: MemoryOffer): Promise<void> {
  await change((list) => {
    if (!list.some((m) => m.id === memory.id)) return list;
    const rest = list.filter((m) => m.id !== memory.id);
    return replaced ? [...rest, replaced] : rest;
  });
}

export async function editTold(id: string, text: string): Promise<void> {
  const note = trimNote(text);
  if (!note) return;
  await change((list) => list.map((m) => (m.id === id ? { ...m, note, quote: note, edited: true } : m)));
}

export async function forgetTold(id: string): Promise<void> {
  await change((list) => list.filter((m) => m.id !== id));
}

export async function forgetAllTold(): Promise<void> {
  await change(() => []);
}
