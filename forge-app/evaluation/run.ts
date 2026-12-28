import { runEvaluation, summarize } from "./runner";

const done = runEvaluation();
console.log(summarize(done));

// --all: every phrase and what it did, not only the ones that failed.
if (process.argv.includes("--all")) {
  for (const r of done.results) console.log(`${r.pass ? "ok  " : "FAIL"} ${r.id} "${r.input}" -> ${JSON.stringify(r.actual)} | ${r.reply}`);
}

// --min=<percent>: exit non-zero when the pass rate drops below the floor (used by CI).
const minArg = process.argv.find((a) => a.startsWith("--min="));
if (minArg) {
  const min = Number(minArg.slice("--min=".length));
  if (!Number.isFinite(min)) {
    console.error(`Invalid ${minArg}; expected a number like --min=85`);
    process.exit(2);
  }
  if (done.passRate * 100 < min) {
    console.error(`Planning evaluation ${(done.passRate * 100).toFixed(1)}% is below the required ${min}%`);
    process.exit(1);
  }
}
