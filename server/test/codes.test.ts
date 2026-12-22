import { describe, expect, it } from "vitest";
import { count, fingerprint, isOn, newCode, normalizeCode } from "../src/codes";
import { testEnv } from "./apply-migrations";

const { DB } = testEnv;
const DAY = "2026-12-22";
const used = (total: number, large: number) => DB.prepare("INSERT INTO usage VALUES ('h', ?, ?, ?)").bind(DAY, total, large).run();

describe("reading a code", () => {
  it.each(["forge-7kqm-2xvd", " FORGE 7KQM 2XVD ", "7kqm2xvd", "forge7kqm2xvd", "Forge–7kqm–2xvd"])("reads %s", (typed) =>
    expect(normalizeCode(typed)).toBe("forge-7kqm-2xvd"));
  it.each(["", "forge", "forge-7kqm", "forge-7kqm-2xv0", "forge-7kqm-2xvdd", "x".repeat(5000)])("refuses %s", (typed) =>
    expect(normalizeCode(typed)).toBeNull());
  it("makes codes that read back, and never the same one", () => {
    const codes = Array.from({ length: 200 }, newCode);
    for (const c of codes) expect(normalizeCode(c)).toBe(c);
    expect(new Set(codes).size).toBe(200);
  });
  it("never keeps the code in its fingerprint", async () => {
    expect(await fingerprint("forge-7kqm-2xvd")).toMatch(/^[0-9a-f]{64}$/);
    expect(await fingerprint("forge-7kqm-2xvd")).not.toBe(await fingerprint("forge-7kqm-2xve"));
  });
});

it("knows which codes work", async () => {
  await DB.prepare("INSERT INTO codes VALUES ('a', 'tester 1', 1, ?1), ('b', 'tester 2', 0, ?1)").bind(DAY).run();
  expect([await isOn(DB, "a"), await isOn(DB, "b"), await isOn(DB, "c")]).toEqual([true, false, false]);
});

describe("the daily limits", () => {
  it("lets exactly the last one through", async () => {
    await used(299, 0);
    const all = await Promise.all(Array.from({ length: 20 }, () => count(DB, "h", DAY, false)));
    expect(all.filter(Boolean)).toHaveLength(1);
  });
  it("stops large ones at 60 but still lets words through", async () => {
    await used(60, 60);
    expect(await count(DB, "h", DAY, true)).toBe(false);
    expect(await count(DB, "h", DAY, false)).toBe(true);
    expect(await count(DB, "h", "2026-12-23", true)).toBe(true);
  });
  it("counts what it lets through", async () => {
    await count(DB, "h", DAY, true);
    await count(DB, "h", DAY, false);
    expect(await DB.prepare("SELECT total, large FROM usage").first()).toEqual({ total: 2, large: 1 });
  });
});
