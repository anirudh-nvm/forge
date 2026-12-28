/** No 0, 1, i, l or o: they get mixed up when read aloud or copied. */
const LETTERS = "23456789abcdefghjkmnpqrstuvwxyz";
const LENGTH = 8;

export const DAILY_LIMIT = 300;
/** Photos, voice notes and videos. */
export const DAILY_LARGE_LIMIT = 60;

const written = (letters: string) => `forge-${letters.slice(0, 4)}-${letters.slice(4)}`;

/** Forgives capitals, spaces and missing dashes. Null when it can't be a code. */
export function normalizeCode(typed: string): string | null {
  if (typed.length > 60) return null;
  const plain = typed.toLowerCase().replace(/[^a-z0-9]/g, "");
  const letters = plain.length === LENGTH ? plain : plain.replace(/^forge/, "");
  if (letters.length !== LENGTH || [...letters].some((l) => !LETTERS.includes(l))) return null;
  return written(letters);
}

export function newCode(): string {
  let letters = "";
  // Bytes past the last full round of letters are skipped, so each letter is equally likely.
  const usable = 256 - (256 % LETTERS.length);
  while (letters.length < LENGTH) {
    const [byte] = crypto.getRandomValues(new Uint8Array(1));
    if (byte < usable) letters += LETTERS[byte % LETTERS.length];
  }
  return written(letters);
}

/** What is stored instead of the code. */
export async function fingerprint(code: string): Promise<string> {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(code));
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function isOn(db: D1Database, hash: string): Promise<boolean> {
  return (await db.prepare("SELECT is_on FROM codes WHERE hash = ?").bind(hash).first<number>("is_on")) === 1;
}

/** Counts one request, or returns false when the day is used up. One statement, so many at once can't slip past. */
export async function count(db: D1Database, hash: string, day: string, large: boolean): Promise<boolean> {
  const row = await db
    .prepare(
      `INSERT INTO usage (hash, day, total, large) VALUES (?1, ?2, 1, ?3)
       ON CONFLICT (hash, day) DO UPDATE SET total = total + 1, large = large + ?3
       WHERE total < ?4 AND large + ?3 <= ?5
       RETURNING total`
    )
    .bind(hash, day, large ? 1 : 0, DAILY_LIMIT, DAILY_LARGE_LIMIT)
    .first();
  return row !== null;
}
