import { beforeAll, describe, expect, it, vi } from "vitest";
import { loadEvaluation, runChange, runEvaluation, runFirstPlan, summarize } from "../evaluation/runner";

const evaluation = loadEvaluation();

beforeAll(() => void vi.spyOn(console, "log").mockImplementation(() => {}));

describe("what people type to plan a day", () => {
  it.each(evaluation.first.map((c) => [c.at ? `${c.say} (at ${c.at})` : c.say, c] as const))("%s", (_, one) => {
    const { actual, pass } = runFirstPlan(one);
    expect(pass ? one.plan : actual).toEqual(one.plan);
  });
});

describe("what people type about a planned day", () => {
  it.each(evaluation.cases.map((c) => [c.input, c] as const))("%s", (_, one) => {
    const { actual, pass } = runChange(evaluation, one);
    expect(pass ? one.expect : actual).toEqual(one.expect);
  });

  it("says what went wrong in the report", () => {
    const [first] = evaluation.cases;
    const { results, passRate } = runEvaluation({ ...evaluation, first: [], cases: [first, { ...first, expect: ["- something else"] }] });
    expect(passRate).toBe(0.5);
    expect(summarize({ results, passRate })).toMatch(/1\/2 passed \(50\.0%\)\n {2}FAIL .*something else/s);
  });
});
