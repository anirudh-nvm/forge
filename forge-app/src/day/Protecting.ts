/**
 * "Forge never presents tasks first. It presents commitments."
 * (daily-experience.md: "Today we're protecting ○ College ○ DSA ○ Gym")
 *
 * The names of what today protects, in the user's own words, once each:
 * split sessions are one promise, and meals aren't promises.
 */
import type { Commitment } from "../types/commitment";
import { displayTitle, isKept } from "../types/commitment";

const SESSION_SUFFIX = / \(session \d+\/\d+\)$/;
const NOT_A_PROMISE = new Set(["breakfast", "lunch", "dinner", "sleep", "wake up", "break"]);

export function protectedNames(commitments: Commitment[]): string[] {
  const seen = new Set<string>();
  const names: string[] = [];
  const stillOn = commitments.filter((c) => !c.completed || isKept(c));
  const ordered = stillOn.sort((a, b) => toMinutes(a.startTime) - toMinutes(b.startTime));
  for (const c of ordered) {
    const name = displayTitle(c).replace(SESSION_SUFFIX, "").toLowerCase();
    const canonical = c.title.replace(SESSION_SUFFIX, "").toLowerCase();
    if (NOT_A_PROMISE.has(canonical) || seen.has(name)) continue;
    seen.add(name);
    names.push(name);
  }
  return names;
}

function toMinutes(time: string): number {
  const m = time.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (!m) return 0;
  let h = parseInt(m[1], 10) % 12;
  if (m[3].toUpperCase() === "PM") h += 12;
  return h * 60 + parseInt(m[2], 10);
}
