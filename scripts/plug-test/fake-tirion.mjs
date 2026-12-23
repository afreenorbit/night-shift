// A stand-in for the Tirion CLI, used only by `npm run plug-test`. It is called with Tirion's real command
// line (`--cd <worktree> ... --prompt <task>`), reads the flag and its kept value from the task, and edits
// the flag out of sample-app/ deterministically:
// - `if (isEnabled("<flag>")) { ... } [else { ... }]` (also negated) keeps the branch that runs for the
//   kept value and drops the check; statements made unreachable by a kept `return` go too;
// - `test("... <flag> ...", ...)` blocks in sample-app/test (the legacy-behaviour tests) are deleted.
// It prints Tirion's status lines. When PLUG_TEST_TIRION_LOG is set, every call is appended to that file.
// With PLUG_TEST_HALF_REPAIR set (`plug-test --during-repair`), a repair round (a task with "Repair round:") is
// different: the first one writes half a repair (a `half a repair` comment in a tracked file under sample-app/src
// and one new file there), records that in the PLUG_TEST_HALF_REPAIR file and in the log, then waits to be killed;
// any later one writes the whole repair (one comment in the same tracked file) and completes.
import { appendFileSync, existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

const args = process.argv.slice(2);
const option = (name) => {
  const index = args.indexOf(name);
  return index >= 0 ? args[index + 1] : undefined;
};
const dir = option("--cd") ?? process.cwd();
const prompt = option("--prompt") ?? "";
const flag = /Remove the retired feature flag `([A-Za-z][A-Za-z0-9_-]*)`/.exec(prompt)?.[1];
const kept = /retired as "(on|off)"/.exec(prompt)?.[1];

const HALF_REPAIR_MARKER = "half a repair";
const HALF_REPAIR_FILE = "sample-app/src/half-repair.mjs";
const halfRepairState = process.env.PLUG_TEST_HALF_REPAIR;
const repairRound = Boolean(halfRepairState) && prompt.includes("Repair round:");

function logCall(extra = {}) {
  if (!process.env.PLUG_TEST_TIRION_LOG) return;
  appendFileSync(process.env.PLUG_TEST_TIRION_LOG, `${JSON.stringify({ at: new Date().toISOString(), flag: flag ?? null, ...extra })}\n`);
}

/** The repair round of `--during-repair`: half a repair and a wait for the kill, or after the restart the whole repair. */
async function repair() {
  const target = sourceFiles("src").sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : 0))[0];
  if (!target) {
    logCall({ repair: "none", dir });
    console.log("tirion: failed there is no source file to repair");
    process.exit(1);
  }
  if (existsSync(halfRepairState)) {
    appendFileSync(target.path, "\n// Plug test: the SonarQube finding is repaired.\n");
    logCall({ repair: "whole", dir, changed: target.file });
    console.log(`tirion: completed repaired the SonarQube finding in ${target.file}`);
    process.exit(0);
  }
  appendFileSync(target.path, `\n// ${HALF_REPAIR_MARKER}: this round was cut off before its checks ran.\n`);
  writeFileSync(join(dir, ...HALF_REPAIR_FILE.split("/")),
    `// ${HALF_REPAIR_MARKER}: a new file the cut-off round never finished.\nexport const halfRepair = true;\n`);
  writeFileSync(halfRepairState, `${JSON.stringify({ at: new Date().toISOString(), dir })}\n`);
  logCall({ repair: "half", dir, marker: HALF_REPAIR_MARKER, changed: target.file, created: HALF_REPAIR_FILE });
  // Wait for the kill. Should it not come, stop once the crew that started this is gone, or after two minutes.
  const parent = process.ppid;
  const until = Date.now() + 120_000;
  while (Date.now() < until && process.ppid === parent) await sleep(200);
  console.log("tirion: failed the repair round was never finished");
  process.exit(1);
}

if (!repairRound) logCall();
console.log(`tirion: session sess_plugtest_${Date.now().toString(36)}`);
if (repairRound) await repair();

if (!flag || !kept) {
  console.log("tirion: failed the task names no flag to remove");
  process.exit(2);
}
const keep = kept === "on";

function indentOf(line) {
  return /^\s*/.exec(line)[0].length;
}

function dedent(line) {
  return line.startsWith("  ") ? line.slice(2) : line;
}

function closingLine(lines, from, indent, allowElse) {
  for (let index = from; index < lines.length; index += 1) {
    const text = lines[index].trimEnd();
    if (text === `${indent}}` || (allowElse && text === `${indent}} else {`)) return index;
  }
  return -1;
}

/** Replaces each whole-condition check of the flag with the branch that survives. */
function removeChecks(lines) {
  const escaped = flag.replace(/[-]/g, "\\-");
  const check = new RegExp(`^(\\s*)if \\((!?)isEnabled\\("${escaped}"\\)\\) \\{\\s*$`);
  for (;;) {
    const start = lines.findIndex((line) => check.test(line));
    if (start < 0) return lines;
    const [, indent, negation] = check.exec(lines[start]);
    const thenEnd = closingLine(lines, start + 1, indent, true);
    if (thenEnd < 0) return lines;
    const hasElse = lines[thenEnd].trimEnd().endsWith("else {");
    const end = hasElse ? closingLine(lines, thenEnd + 1, indent, false) : thenEnd;
    if (end < 0) return lines;
    const runsThen = negation ? !keep : keep;
    const body = runsThen ? lines.slice(start + 1, thenEnd) : hasElse ? lines.slice(thenEnd + 1, end) : [];
    const replacement = body.map(dedent);
    let removeUntil = end;
    const last = replacement.filter((line) => line.trim()).at(-1);
    if (last && last.trim().startsWith("return ")) {
      // Whatever followed the check in the same block can no longer run.
      let index = end + 1;
      while (index < lines.length && (!lines[index].trim() || indentOf(lines[index]) >= indent.length)) index += 1;
      while (index - 1 > end && !lines[index - 1].trim()) index -= 1;
      removeUntil = index - 1;
    }
    lines.splice(start, removeUntil - start + 1, ...replacement);
  }
}

/** Deletes the `test(...)` blocks whose title names the flag (they cover only the dropped behaviour). */
function removeLegacyTests(lines) {
  for (;;) {
    const start = lines.findIndex((line) => /^test\(/.test(line) && line.includes(flag));
    if (start < 0) return lines;
    const end = lines.findIndex((line, index) => index > start && line.trimEnd() === "});");
    if (end < 0) return lines;
    const from = start > 0 && !lines[start - 1].trim() ? start - 1 : start;
    lines.splice(from, end - from + 1);
  }
}

function sourceFiles(folder) {
  try {
    return readdirSync(join(dir, "sample-app", folder))
      .filter((name) => name.endsWith(".mjs"))
      .map((name) => ({ path: join(dir, "sample-app", folder, name), file: `sample-app/${folder}/${name}` }));
  } catch {
    return [];
  }
}

const changed = [];
const leftovers = [];
for (const folder of ["src", "test"]) {
  for (const { path, file } of sourceFiles(folder)) {
    const text = readFileSync(path, "utf8");
    if (!text.includes(flag)) continue;
    const eol = text.includes("\r\n") ? "\r\n" : "\n";
    let lines = text.split(/\r?\n/);
    lines = folder === "src" ? removeChecks(lines) : removeLegacyTests(lines);
    const next = lines.join(eol);
    if (next !== text) {
      writeFileSync(path, next);
      changed.push(file);
    }
    if (next.includes(flag)) leftovers.push(file);
  }
}

if (leftovers.length > 0) {
  console.log(`tirion: failed \`${flag}\` is still mentioned in ${leftovers.join(", ")}`);
  process.exit(1);
}
console.log(`tirion: completed removed \`${flag}\` (kept ${kept}) from ${changed.length} file(s): ${changed.join(", ") || "none"}`);
