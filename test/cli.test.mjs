import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const cli = fileURLToPath(new URL("../src/cli.mjs", import.meta.url));

test("the shift refuses to start without GITHUB_TOKEN", () => {
  const env = { ...process.env, SONAR_PROJECT_KEY: "sample" };
  for (const key of ["GITHUB_TOKEN", "DISCORD_WEBHOOK_URL", "DISCORD_BOT_TOKEN", "NODE_TEST_CONTEXT"]) delete env[key];
  const result = spawnSync(process.execPath, [cli, "--shift", "no-token"], { env, encoding: "utf8", windowsHide: true });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /^Set GITHUB_TOKEN .*Contents and Pull requests read\/write/);
});
