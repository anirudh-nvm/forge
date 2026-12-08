import { summarizeEvaluation, loadEvaluationCases, runEvaluation } from "./runner";

const cases = loadEvaluationCases();
console.log(summarizeEvaluation(cases));

if (process.argv.includes("--json")) {
  const { results } = runEvaluation(cases);
  console.log("\nDetailed failures:");
  for (const r of results.filter((r) => !r.pass)) {
    console.log(
      `  ${r.id} "${r.input}" -> ${r.actual.status} ${r.actual.type ?? ""} ${r.actual.target ?? ""}`
    );
  }
}

// --min=<percent>: exit non-zero when the pass rate drops below the floor (used by CI).
const minArg = process.argv.find((a) => a.startsWith("--min="));
if (minArg) {
  const min = Number(minArg.slice("--min=".length));
  if (!Number.isFinite(min)) {
    console.error(`Invalid ${minArg}; expected a number like --min=85`);
    process.exit(2);
  }
  const { passRate } = runEvaluation(cases);
  const percent = passRate * 100;
  if (percent < min) {
    console.error(`Planning evaluation ${percent.toFixed(1)}% is below the required ${min}%`);
    process.exit(1);
  }
}
