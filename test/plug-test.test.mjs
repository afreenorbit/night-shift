import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { droppedRepairLine, KILL_POINTS, plugTestMode, USAGE } from "../scripts/plug-test.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const script = fileURLToPath(new URL("../scripts/plug-test.mjs", import.meta.url));

// The plug test pushes to temporary bare git repositories and runs for up to two minutes. Environments that
// cannot do that (some sandboxes) set NIGHT_SHIFT_SKIP_PLUG_TEST to skip it.
const skip = process.env.NIGHT_SHIFT_SKIP_PLUG_TEST
  ? "NIGHT_SHIFT_SKIP_PLUG_TEST is set: skipping the pull-the-plug test (run `npm run plug-test` on a host with git)"
  : false;

function run() {
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [script], { cwd: root, env, windowsHide: true });
    let output = "";
    child.stdout.setEncoding("utf8").on("data", (chunk) => { output += chunk; });
    child.stderr.setEncoding("utf8").on("data", (chunk) => { output += chunk; });
    child.on("error", reject);
    child.on("close", (code) => resolve({ code, output }));
  });
}

test("npm run plug-test survives a hard kill and passes", { skip, timeout: 150_000 }, async () => {
  const { code, output } = await run();
  assert.equal(code, 0, `plug-test exited with ${code}:\n${output}`);
  assert.match(output, /^PASS: /m, output);
  assert.match(output, /Pulled the plug at step \S+ of flag \S+/, output);
});

test("the command line picks one mode; the default and --every-step read as before", () => {
  assert.deepEqual(plugTestMode([]), { mode: "default", keep: false });
  assert.deepEqual(plugTestMode(["--keep"]), { mode: "default", keep: true });
  assert.deepEqual(plugTestMode(["--every-step"]), { mode: "every-step", keep: false });
  assert.deepEqual(plugTestMode(["--kill-after", "merge"]), { mode: "kill-after", keep: false, killAfter: "merge" });
  assert.deepEqual(plugTestMode(["--kill-after", "merge", "--every-step"]), { mode: "every-step", keep: false });
  assert.deepEqual(plugTestMode(["--during-repair", "--keep"]), { mode: "during-repair", keep: true });
  assert.equal(plugTestMode(["--kill-after", "nap"]).error, `--kill-after needs one of: ${KILL_POINTS.join(", ")}`);
  assert.equal(plugTestMode(["--kill-after"]).mode, "error");
  assert.equal(plugTestMode(["--during-repair", "--every-step"]).error, "--during-repair cannot be combined with --every-step");
  assert.equal(plugTestMode(["--during-repair", "--help"]).mode, "help");
  for (const option of ["--kill-after <step>", "--every-step", "--during-repair", "--keep", "--help"]) assert.ok(USAGE.includes(option), option);
});

test("the dropped-repair line must name the flag and every dropped file", () => {
  const files = ["sample-app/src/cart.mjs", "sample-app/src/half-repair.mjs"];
  const line = "restarted during publishing: night-shift/gift_wrap_option was already pushed at 1234567, 0 repair rounds used; " +
    "dropped the unfinished repair in sample-app/src/cart.mjs, sample-app/src/half-repair.mjs";
  const log = [
    { role: "Supervisor", flag: "gift_wrap_option", message: "process stopped earlier; resuming (restart 1)" },
    { role: "Supervisor", flag: "gift_wrap_option", message: line }
  ];
  assert.equal(droppedRepairLine(log, "gift_wrap_option", files), line);
  assert.equal(droppedRepairLine(log, "other_flag", files), null);
  assert.equal(droppedRepairLine(log, "gift_wrap_option", [...files, "sample-app/src/more.mjs"]), null);
  assert.equal(droppedRepairLine(log, "gift_wrap_option", ["sample-app/src/cart"]), null, "a file is named whole, not as a prefix");
  assert.equal(droppedRepairLine(log, "gift_wrap_option", []), null);
  const clean = [{ flag: "gift_wrap_option", message: line.slice(0, line.indexOf("; dropped")) }];
  assert.equal(droppedRepairLine(clean, "gift_wrap_option", files), null, "a restart that dropped nothing names no file");
  assert.equal(droppedRepairLine([null, {}], "gift_wrap_option", files), null);
});
