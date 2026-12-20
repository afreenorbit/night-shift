// A stand-in for the Tirion CLI, used only by `npm run plug-test`. It is called with Tirion's real command
// line (`--cd <worktree> ... --prompt <task>`), reads the flag and its kept value from the task, and edits
// the flag out of sample-app/ deterministically:
// - `if (isEnabled("<flag>")) { ... } [else { ... }]` (also negated) keeps the branch that runs for the
//   kept value and drops the check; statements made unreachable by a kept `return` go too;
// - `test("... <flag> ...", ...)` blocks in sample-app/test (the legacy-behaviour tests) are deleted.
// It prints Tirion's status lines. When PLUG_TEST_TIRION_LOG is set, every call is appended to that file.
import { appendFileSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const args = process.argv.slice(2);
const option = (name) => {
  const index = args.indexOf(name);
  return index >= 0 ? args[index + 1] : undefined;
};
const dir = option("--cd") ?? process.cwd();
const prompt = option("--prompt") ?? "";
const flag = /Remove the retired feature flag `([A-Za-z][A-Za-z0-9_-]*)`/.exec(prompt)?.[1];
const kept = /retired as "(on|off)"/.exec(prompt)?.[1];

if (process.env.PLUG_TEST_TIRION_LOG) {
  appendFileSync(process.env.PLUG_TEST_TIRION_LOG, `${JSON.stringify({ at: new Date().toISOString(), flag: flag ?? null })}\n`);
}
console.log(`tirion: session sess_plugtest_${Date.now().toString(36)}`);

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
