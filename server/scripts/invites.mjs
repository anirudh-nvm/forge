import { createHash, randomInt } from "node:crypto";

/** The same letters as src/codes.ts. */
export const ALPHABET = "23456789abcdefghjkmnpqrstuvwxyz";
const LABEL = /^[A-Za-z0-9](?:[A-Za-z0-9 -]{0,38}[A-Za-z0-9])?$/;
const HOW = 'use: add "tester 1", list, off "tester 1", on "tester 1" or delete "tester 1". add --local to practise.';

export function newCode() {
  const letters = Array.from({ length: 8 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
  return `forge-${letters.slice(0, 4)}-${letters.slice(4)}`;
}

/**
 * What to run for a command. Labels are checked, so they can't change the SQL.
 * @param {string[]} args
 * @param {string} today
 * @returns {{ problem: string } | { sql: string, code?: string }}
 */
export function plan(args, today) {
  const [what, label, ...rest] = args;
  if (what === "list" && args.length === 1) {
    return {
      sql:
        `SELECT label, is_on, COALESCE(SUM(CASE WHEN day = '${today}' THEN total END), 0) AS today, ` +
        `COALESCE(SUM(total), 0) AS fortnight FROM codes LEFT JOIN usage ON usage.hash = codes.hash ` +
        `AND day > date('${today}', '-14 days') GROUP BY codes.hash ORDER BY made_on, label`,
    };
  }
  if (!["add", "off", "on", "delete"].includes(what) || label === undefined || rest.length > 0) return { problem: HOW };
  if (!LABEL.test(label)) return { problem: "a label is up to 40 letters, numbers, spaces and dashes." };
  if (what === "delete") {
    // Their counts first: they are found by the code.
    return { sql: `DELETE FROM usage WHERE hash IN (SELECT hash FROM codes WHERE label = '${label}'); DELETE FROM codes WHERE label = '${label}' RETURNING label` };
  }
  if (what !== "add") return { sql: `UPDATE codes SET is_on = ${what === "on" ? 1 : 0} WHERE label = '${label}' RETURNING label` };
  const code = newCode();
  const hash = createHash("sha256").update(code).digest("hex");
  return {
    code,
    sql: `INSERT INTO codes (hash, label, is_on, made_on) VALUES ('${hash}', '${label}', 1, '${today}') ON CONFLICT (label) DO NOTHING RETURNING label`,
  };
}

/** @param {{ label: string, is_on: number, today: number, fortnight: number }[]} rows */
export function report(rows) {
  if (rows.length === 0) return "no codes yet.";
  const wide = Math.max(...rows.map((r) => r.label.length));
  return rows
    .map((r) => `${r.label.padEnd(wide)}  ${r.is_on ? "on " : "off"}  today ${String(r.today).padEnd(4)} last 14 days ${r.fortnight}`)
    .join("\n");
}
