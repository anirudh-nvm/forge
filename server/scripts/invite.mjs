import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { plan, report } from "./invites.mjs";

const local = process.argv.includes("--local");
const args = process.argv.slice(2).filter((a) => a !== "--local");
const made = plan(args, new Date().toISOString().slice(0, 10));
if ("problem" in made) {
  console.error(made.problem);
  process.exit(1);
}

let rows;
try {
  // An argument list, never a shell line.
  const where = local ? "--local" : "--remote";
  const out = execFileSync("npx", ["wrangler", "d1", "execute", "forge-codes", where, "--json", "--command", made.sql], {
    cwd: fileURLToPath(new URL("..", import.meta.url)),
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  rows = JSON.parse(out.slice(out.indexOf("["))).at(-1).results;
} catch (e) {
  console.error(`that didn't work:\n${e.stderr || e.stdout || e.message}`);
  process.exit(1);
}

const [what, label] = args;
if (what === "list") {
  console.log(report(rows));
} else if (rows.length === 0) {
  console.error(what === "add" ? `there is already a code for ${label}.` : `there is no code for ${label}.`);
  process.exit(1);
} else if (what === "add") {
  console.log(`${made.code}\n\nsend this to ${label}. it can't be shown again.`);
} else {
  console.log(what === "delete" ? `${label}'s code and its counts are gone.` : `${label}'s code is ${what}.`);
}
