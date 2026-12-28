import { describe, expect, it } from "vitest";
import { ALPHABET, newCode as scriptCode, plan, report } from "../scripts/invites.mjs";
import { count, fingerprint, isOn, normalizeCode } from "../src/codes";
import { testEnv } from "./apply-migrations";

const { DB } = testEnv;
const TODAY = "2026-12-22";

describe("the invite command", () => {
  it("makes codes the server reads, and stores only a fingerprint", async () => {
    const made = plan(["add", "tester 1"], TODAY);
    if (!("code" in made) || !made.code) throw new Error("no code");
    expect(normalizeCode(made.code)).toBe(made.code);
    expect(made.sql).toContain(await fingerprint(made.code));
    expect(made.sql).not.toContain(made.code);
    expect(new Set(Array.from({ length: 200 }, scriptCode)).size).toBe(200);
    expect([...ALPHABET].every((l) => normalizeCode(`forge-${l.repeat(4)}-${l.repeat(4)}`))).toBe(true);
  });
  it.each(["", "a'; DROP TABLE codes; --", 'x"y', "x".repeat(41), "a\nb", "$(whoami)", " "])("refuses the label %j", (label) => {
    for (const what of ["add", "off", "on", "delete"]) expect(plan([what, label], TODAY)).toHaveProperty("problem");
  });
  it("only does what it knows", () => {
    for (const args of [[], ["explode"], ["add"], ["add", "a", "b"]]) expect(plan(args, TODAY)).toHaveProperty("problem");
    expect(plan(["off", "tester 1"], TODAY)).toEqual({ sql: "UPDATE codes SET is_on = 0 WHERE label = 'tester 1' RETURNING label" });
    expect(plan(["on", "tester 1"], TODAY)).toEqual({ sql: "UPDATE codes SET is_on = 1 WHERE label = 'tester 1' RETURNING label" });
  });
  it("forgets someone completely, and only them", async () => {
    const run = (args: string[]) => {
      const made = plan(args, TODAY);
      if ("problem" in made) throw new Error(made.problem);
      return DB.batch(made.sql.split("; ").map((one) => DB.prepare(one)));
    };
    await run(["add", "leaving"]);
    await run(["add", "staying"]);
    const hashes = await DB.prepare("SELECT label, hash FROM codes").all<{ label: string; hash: string }>();
    const hashOf = (label: string) => hashes.results.find((r) => r.label === label)!.hash;
    for (const label of ["leaving", "staying"]) await count(DB, hashOf(label), TODAY, false);

    expect((await run(["delete", "leaving"])).at(-1)?.results).toEqual([{ label: "leaving" }]);
    expect(await isOn(DB, hashOf("leaving"))).toBe(false);
    expect((await DB.prepare("SELECT hash FROM usage").all()).results).toEqual([{ hash: hashOf("staying") }]);
    expect((await run(["delete", "nobody"])).at(-1)?.results).toEqual([]);
  });
  it("lists people without showing a code or fingerprint", () => {
    expect(plan(["list"], TODAY)).toHaveProperty("sql", expect.stringMatching(/^SELECT label, is_on, /));
    expect(report([{ label: "tester 1", is_on: 1, today: 12, fortnight: 140 }, { label: "sam", is_on: 0, today: 0, fortnight: 3 }])).toBe(
      "tester 1  on   today 12   last 14 days 140\nsam       off  today 0    last 14 days 3"
    );
    expect(report([])).toBe("no codes yet.");
  });
});
