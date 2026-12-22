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

let era = 0;
/** Changes when Forge is reset, so a reply from before can't save into the fresh start. */
export const memoryEra = () => era;

export function resetWith(clear: () => Promise<void>): Promise<void> {
  era++;
  const run = last.then(clear);
  last = run.catch(() => {});
  return run;
}

/** Undone ones never come back as "the one before". */
const undone = new Set<string>();

/** Returns the memory it really replaced, as it was at that moment. */
export async function keepOffer({ memory, replaced }: MemoryOffer, since = era): Promise<ToldMemory | undefined> {
  let removed: ToldMemory | undefined;
  await change((list) => {
    if (since !== era) throw new Error("forge was reset");
    if (list.some((m) => m.id === memory.id)) return list;
    removed = list.find((m) => m.id === replaced?.id);
    const kept = list.filter((m) => m !== removed);
    if (kept.length >= MAX_MEMORIES) throw new Error("memory is full");
    return [...kept, memory];
  });
  undone.delete(memory.id);
  return removed;
}

export async function undoOffer({ memory, replaced }: MemoryOffer): Promise<void> {
  await change((list) => {
    if (!list.some((m) => m.id === memory.id)) return list;
    const rest = list.filter((m) => m.id !== memory.id);
    return replaced && !undone.has(replaced.id) ? [...rest, replaced] : rest;
  });
  undone.add(memory.id);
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
