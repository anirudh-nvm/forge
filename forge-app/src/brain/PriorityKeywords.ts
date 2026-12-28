/** What belongs to each thing they can ask Forge to protect. */
export const PRIORITY_KEYWORDS: Record<string, string[]> = {
  health: ["gym", "run", "walk", "sleep", "recovery", "stretching", "yoga", "exercise", "meditation", "physio", "stretch", "workout", "swim", "cycling"],
  studies: ["study", "dsa", "assignment", "revision", "reading", "class", "exam", "lecture", "homework", "mock", "test", "pyqs", "course", "prep", "learning", "writing"],
  work: ["work", "meeting", "email", "project", "standup", "review", "deadline", "office", "client", "presentation", "admin"],
  finances: ["budget", "investing", "freelance", "interview", "finance", "taxes", "expenses", "bills"],
  relationships: ["family", "friends", "partner", "call", "dinner", "hangout", "parents", "mom", "dad"],
  building: ["startup", "coding", "design", "marketing", "meetings", "product", "sprint", "project", "ship", "launch"],
  promises: ["promise"],
};

const words = (text: string) => text.toLowerCase().split(/[^a-z]+/).filter(Boolean);
const SMALL = new Set(["the", "and", "for", "with"]);

/** Whether it's about any of these: "health" is the gym, and "my guitar", which they wrote themselves, is guitar. */
export function isAbout({ title, label = "" }: { title: string; label?: string }, areas: string[]): boolean {
  const have = new Set(words(`${title} ${label}`));
  return areas
    .flatMap((area) => PRIORITY_KEYWORDS[area] ?? words(area).filter((w) => w.length > 2 && !SMALL.has(w)))
    .some((word) => have.has(word) || have.has(`${word}s`));
}
