import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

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
