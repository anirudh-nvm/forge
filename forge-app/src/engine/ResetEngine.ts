import { setStartedEarly } from "../day/ForgeDay";
import * as ExperimentEngine from "../memory/ExperimentEngine";
import { resetWith } from "../mentor/ToldMemoryStore";
import { StorageEngine } from "../storage/StorageEngine";

/** Starts over: everything of theirs goes, from the phone and from memory. */
export async function resetForge(): Promise<void> {
  ExperimentEngine.reset();
  setStartedEarly(null);
  await resetWith(() => StorageEngine.clearAll());
}
