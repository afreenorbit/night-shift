import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { after, before, test } from "node:test";
import { FileSubagentSessionStore } from "@future-agi/omega-core";
import { normaliseConfig } from "../src/crew-config.mjs";
import {
  TIRION_PROFILE_ID, TIRION_SUPERVISOR_ID, cleanupPrompt, parseTirionOutput, runTirion, sonarFixPrompt, tirionArgs, tirionEnv
} from "../src/tirion-worker.mjs";

// Stands in for tirion.exe: records how it was called, prints Tirion's status lines.
const fakeTirion = `import { appendFileSync } from "node:fs";
import { join } from "node:path";
const args = process.argv.slice(2);
const prompt = args[args.indexOf("--prompt") + 1] ?? "";
appendFileSync(join(import.meta.dirname, "calls.jsonl"), JSON.stringify({
  args,
  cwd: process.cwd(),
  baseUrl: process.env.ANTHROPIC_BASE_URL ?? null,
  passthrough: process.env.NIGHT_SHIFT_FAKE_PASSTHROUGH ?? null
}) + "\\n");
console.error("tirion: session sess_fake123");
if (prompt.includes("DECLINE")) {
  console.log("I made no change. The S6706 issue can't be fixed within the rules you set, so \`app/resources/localhost-ssl/localhost.key\` is still in place. I didn't run the mocha suite, because nothing changed.");
  console.log("");
  console.log("- **Why deleting it breaks the app:** \`app.js\` (lines 255–262) loads that file ...");
  if (prompt.includes("LONG")) console.log("y".repeat(3000));
  console.error("tirion: completed 3 tool calls");
} else if (prompt.includes("DENY")) {
  console.error("tool: grep, ssl|https");
  console.error("permission: apply_patch, denied under fail-on-ask: Editing this protected content needs approval for this exact edit and its destinations.");
  console.error("permission: denied once: the selected --prompt-permission-mode denied this request; choose allow-and-record or auto-approve-ask ...");
  console.error("tirion: cancelled after 22s, 8 tool calls, 2 files, claude-sonnet-5-5, 90,433 input and 1,374 output tokens, $0.06, session sess_fake123");
  process.exitCode = 1;
} else if (prompt.includes("HANG")) {
  setTimeout(() => {}, 60_000);
} else if (prompt.includes("FAIL")) {
  console.error("tirion: failed tests are still red");
  process.exitCode = 3;
} else {
  console.log("tirion: incomplete first pass");
  console.log("tirion: completed removed the flag");
}
`;

let root;
let bin;
let worktree;
const savedStoreKey = process.env.OMEGA_STORE_KEY;

before(async () => {
  root = await mkdtemp(join(tmpdir(), "tirion-worker-"));
  // Omega encrypts the session store; a fixed test key keeps the tests away from ~/.omega/store.key.
  process.env.OMEGA_STORE_KEY = "a1".repeat(32);
  bin = join(root, "fake-tirion.mjs");
  worktree = join(root, "worktree");
  await writeFile(bin, fakeTirion);
  await mkdir(worktree);
});

after(async () => {
  if (savedStoreKey === undefined) delete process.env.OMEGA_STORE_KEY;
  else process.env.OMEGA_STORE_KEY = savedStoreKey;
  await rm(root, { recursive: true, force: true });
});

async function calls() {
  const text = await readFile(join(root, "calls.jsonl"), "utf8").catch(() => "");
  return text.split("\n").filter(Boolean).map((line) => JSON.parse(line));
}

async function withEnv(values, action) {
  const saved = Object.fromEntries(Object.keys(values).map((key) => [key, process.env[key]]));
  Object.assign(process.env, values);
  try {
    return await action();
  } finally {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

function deadPid() {
  return spawnSync(process.execPath, ["--version"]).pid;
}

function runningRecord(id, task, supervisorProcessId) {
  const now = new Date().toISOString();
  return {
    id, task, profileId: TIRION_PROFILE_ID, profileName: "Tirion", runtime: "code-agent", status: "running",
    supervisorId: TIRION_SUPERVISOR_ID, supervisorProcessId,
    createdAt: now, updatedAt: now, startedAt: now, budget: { maxDurationMs: 3_600_000 }
  };
}

test("builds the Tirion command line, with the model only when given", () => {
  assert.deepEqual(tirionArgs({ dir: "/w", task: "do it" }), [
    "--cd", "/w", "--mode", "build", "--access", "workspace", "--prompt-permission-mode", "fail-on-ask",
    "--no-subagents", "--timeout", "900", "--prompt", "do it"
  ]);
  const args = tirionArgs({ dir: "/w", task: "do it", model: "claude-x" });
  assert.deepEqual(args.slice(args.indexOf("--build-base-model"), args.indexOf("--build-base-model") + 2), ["--build-base-model", "claude-x"]);
  assert.deepEqual(args.slice(-2), ["--prompt", "do it"]);
});

test("the child env copies the host env without ANTHROPIC_BASE_URL", () => {
  const env = tirionEnv({ PATH: "/bin", ANTHROPIC_API_KEY: "k", ANTHROPIC_BASE_URL: "http://proxy", anthropic_base_url: "x", NODE_TEST_CONTEXT: "child" });
  assert.deepEqual(env, { PATH: "/bin", ANTHROPIC_API_KEY: "k" });
});

test("Tirion never gets the crew's GitHub token", () => {
  assert.deepEqual(tirionEnv({ PATH: "/bin", GITHUB_TOKEN: "t", gh_token: "t" }), { PATH: "/bin" });
});

test("parses the session id and the last summary line", () => {
  const parsed = parseTirionOutput("noise\r\ntirion: session sess_ab-12\r\ntirion: incomplete x\r\nmore\r\ntirion: completed all done\r\n");
  assert.deepEqual(parsed, { sessionId: "sess_ab-12", summary: "tirion: completed all done", denials: [] });
  assert.deepEqual(parseTirionOutput("nothing"), { sessionId: null, summary: null, denials: [] });
});

test("a cancelled summary line counts, and each denial is read once, at most five", () => {
  const reason = "Editing this protected content needs approval for this exact edit and its destinations.";
  const parsed = parseTirionOutput([
    "tirion: session sess_939d1292762e7e89",
    "tool: grep, ssl|https",
    `permission: apply_patch, denied under fail-on-ask: ${reason}`,
    `permission: apply_patch, denied under fail-on-ask: ${reason}`,
    "permission: denied once: the selected --prompt-permission-mode denied this request; choose allow-and-record ...",
    "tirion: cancelled after 22s, 8 tool calls, 2 files, claude-sonnet-5-5, $0.06, session sess_939d1292762e7e89"
  ].join("\n"));
  assert.equal(parsed.sessionId, "sess_939d1292762e7e89");
  assert.match(parsed.summary, /^tirion: cancelled after 22s/);
  assert.deepEqual(parsed.denials, [{ tool: "apply_patch", reason }]);

  const many = Array.from({ length: 8 }, (_, index) => `permission: tool_${index}, denied under fail-on-ask: no ${index}`).join("\n");
  assert.deepEqual(parseTirionOutput(many).denials.map((denial) => denial.tool), ["tool_0", "tool_1", "tool_2", "tool_3", "tool_4"]);
});

test("runs Tirion in the worktree through the Omega supervisor and records the session", async () => {
  const storePath = join(root, "store-ok", "sessions.json");
  const result = await withEnv({ ANTHROPIC_BASE_URL: "http://host-proxy", NIGHT_SHIFT_FAKE_PASSTHROUGH: "kept" }, () =>
    runTirion({ dir: worktree, task: "remove flag demo", tirionBin: bin, model: "claude-x", storePath, timeoutMs: 30_000 }));

  assert.equal(result.status, "succeeded");
  assert.equal(result.exitCode, 0);
  assert.equal(result.sessionId, "sess_fake123");
  assert.equal(result.summary, "tirion: completed removed the flag");
  assert.equal(result.restarted, false);
  assert.ok(result.durationMs >= 0);

  const [call] = await calls();
  assert.equal(call.baseUrl, null);
  assert.equal(call.passthrough, "kept");
  assert.equal(call.cwd.toLowerCase(), resolve(worktree).toLowerCase());
  assert.deepEqual(call.args, tirionArgs({ dir: resolve(worktree), task: "remove flag demo", model: "claude-x" }));

  const records = await new FileSubagentSessionStore(storePath).list();
  assert.equal(records.length, 1);
  assert.equal(records[0].id, result.recordId);
  assert.equal(records[0].profileId, "tirion-builder");
  assert.equal(records[0].runtime, "code-agent");
  assert.equal(records[0].status, "succeeded");
  assert.equal(records[0].task, "remove flag demo");
});

test("reports a failed Tirion run with its exit code and summary", async () => {
  const result = await runTirion({
    dir: worktree, task: "FAIL please", tirionBin: bin, storePath: join(root, "store-fail", "sessions.json"), timeoutMs: 30_000
  });
  assert.equal(result.status, "failed");
  assert.equal(result.exitCode, 3);
  assert.equal(result.summary, "tirion: failed tests are still red");
  assert.equal(result.sessionId, "sess_fake123");
});

test("a Tirion run past its time limit is timed out", async () => {
  const result = await runTirion({
    dir: worktree, task: "HANG forever", tirionBin: bin, storePath: join(root, "store-hang", "sessions.json"), timeoutMs: 1_500
  });
  assert.equal(result.status, "timed_out");
  assert.match(result.summary, /no tirion summary line \(timed_out/);
});

test("after a restart, a session a dead supervisor left running is swept and started again", async () => {
  const storePath = join(root, "store-restart", "sessions.json");
  const store = new FileSubagentSessionStore(storePath);
  await store.save(runningRecord("subagent_session_old", "remove flag again", deadPid()));
  await store.save(runningRecord("subagent_session_other", "another task", deadPid()));

  const result = await runTirion({ dir: worktree, task: "remove flag again", tirionBin: bin, storePath, timeoutMs: 30_000 });
  assert.equal(result.status, "succeeded");
  assert.equal(result.restarted, true);

  const records = await store.list();
  const old = records.find((record) => record.id === "subagent_session_old");
  assert.equal(old.status, "failed");
  assert.match(old.error, /restarted/);
  assert.equal(records.find((record) => record.id === result.recordId).status, "succeeded");
});

test("refuses to start a second session while the first one's supervisor is alive", async () => {
  const storePath = join(root, "store-live", "sessions.json");
  const store = new FileSubagentSessionStore(storePath);
  await store.save(runningRecord("subagent_session_live", "still busy", process.ppid));
  const before = (await calls()).length;
  await assert.rejects(
    runTirion({ dir: worktree, task: "still busy", tirionBin: bin, storePath, timeoutMs: 30_000 }),
    /still running: subagent_session_live/
  );
  assert.equal((await calls()).length, before);
  assert.equal((await store.get("subagent_session_live")).status, "running");
});

test("cleanupPrompt states the flag, the kept behaviour and the rules", () => {
  const text = cleanupPrompt({ flag: "new_checkout", keep: true, files: ["sample-app/src/checkout.mjs"] });
  assert.match(text, /Remove the retired feature flag `new_checkout` from sample-app\//);
  assert.match(text, /keep the behaviour the code has when `new_checkout` is on/);
  assert.match(text, /delete only tests that exist solely for the legacy behaviour \(the flag off\)/);
  assert.match(text, /Touch nothing outside sample-app\//);
  assert.match(text, /node --test sample-app\/test\/\*\.test\.mjs/);
  assert.match(text, /- sample-app\/src\/checkout\.mjs/);
  assert.doesNotMatch(text, /Previous attempt|SonarQube|Scout's brief/);
  assert.match(text, /only commands you may run are `npm test`, `node --test sample-app\/test\/\*\.test\.mjs` and plain `git` commands/);
  assert.match(text, /The whole repository's tests must pass, not only sample-app's: run `npm test` too\./);
  assert.match(text, /No inline code: no `node -e` or `--eval`, no `\$\(\.\.\.\)` command substitution, and no piping code into an interpreter/);
  assert.match(text, /Read and edit files only with your file tools/);

  const briefed = cleanupPrompt({ flag: "new_checkout", keep: true, brief: "  checkout.mjs keeps the on branch.\n" });
  assert.match(briefed, /## Scout's brief\ncheckout\.mjs keeps the on branch\./);

  assert.match(cleanupPrompt({ flag: "legacy_banner", keep: false }), /when `legacy_banner` is off/);
  assert.throws(() => cleanupPrompt({ flag: "bad flag", keep: true }), /Invalid flag name/);
  assert.throws(() => cleanupPrompt({ flag: "ok", keep: "yes" }), /keep must be a boolean/);
});

test("cleanupPrompt adds previous failures and SonarQube issues when given", () => {
  const text = cleanupPrompt({
    flag: "new_checkout",
    keep: false,
    failures: ["not ok 1 - checkout total", "x".repeat(5000)],
    sonarIssues: [{ rule: "javascript:S1481", severity: "MINOR", message: "Remove unused variable", file: "sample-app/src/checkout.mjs", line: 12 }]
  });
  assert.match(text, /## Previous attempt failed/);
  assert.match(text, /not ok 1 - checkout total/);
  assert.ok(!text.includes("x".repeat(4001)));
  assert.match(text, /## SonarQube issues to fix/);
  assert.match(text, /- sample-app\/src\/checkout\.mjs:12 \[MINOR\] javascript:S1481: Remove unused variable/);
  // After loyalty_tiers_v1 (PR #14), where a fix round silenced S2871 and rewrote the test to match the bug.
  assert.match(text, /Fix the defect each issue points at, not only the warning/);
  assert.match(text, /Never change a comment or a test's expected values to match code that SonarQube flagged as wrong/);
  assert.match(cleanupPrompt({ flag: "f", keep: true, failures: "tests failed" }), /tests failed/);
});

const probateConfig = normaliseConfig({
  app: {
    root: ".", src: "app", test: "test/unit", approvals: "config/approvals.json",
    alsoSearch: ["config/default.yaml"], testFilePattern: String.raw`\.test\.js$`
  },
  commands: { test: { args: ["{root}/node_modules/runner/run.js"], env: { NODE_PATH: "." } } },
  flagUsage: "The code reads a toggle as featureToggle.isEnabled(featureToggles, 'ft_x'); the toggles are set in config/default.yaml."
});
const probateTitle = "charges the old fee when the increase is switched off";

test("cleanupPrompt for another repository names its folders, command, usage and the approver's titles, never sample-app", () => {
  const text = cleanupPrompt({
    flag: "ft_probate_fee_increase_2026", keep: true, config: probateConfig, repo: "/work/probate",
    legacyTests: [probateTitle, 'rounds "up" (a+b)'], files: ["app/fee.js", "config/default.yaml"]
  });
  assert.match(text, /^Remove the retired feature flag `ft_probate_fee_increase_2026` from the repository\./);
  assert.match(text, /Wherever app checks `ft_probate_fee_increase_2026`, keep the branch that runs when the flag is on/);
  assert.match(text, /The code reads a toggle as featureToggle\.isEnabled\(featureToggles, 'ft_x'\); the toggles are set in config\/default\.yaml\./);
  assert.match(text, /The flag also appears in config\/default\.yaml: remove it there too\./);
  assert.match(text, /- In test\/unit, delete exactly the tests with these titles, which the approver named/);
  assert.ok(text.includes(`  - ${JSON.stringify(probateTitle)}\n`), "each title on its own line");
  assert.ok(text.includes(`  - ${JSON.stringify('rounds "up" (a+b)')}\n`), "a title with quotes is quoted");
  assert.match(text, /must not appear anywhere under app, test\/unit or config\/default\.yaml/);
  assert.match(text, /Leave every other flag, and config\/approvals\.json, as they are\./);
  assert.match(text, /Touch only the files that removing the flag needs\./);
  assert.match(text, /Run `node \/work\/probate\/node_modules\/runner\/run\.js` \(with NODE_PATH=\. in the environment\) and make sure every test passes/);
  assert.match(text, /The only commands you may run are `node \/work\/probate\/node_modules\/runner\/run\.js` \(with NODE_PATH=\. in the environment\) and plain `git` commands/);
  assert.match(text, /- app\/fee\.js\n- config\/default\.yaml/);
  assert.doesNotMatch(text, /sample-app|npm test|node --test|\{root\}|legacy behaviour \(flag/);

  const plain = cleanupPrompt({ flag: "ft_probate_fee_increase_2026", keep: false, config: probateConfig, repo: "/work/probate" });
  assert.match(plain, /delete only tests that exist solely for the legacy behaviour \(the flag on\)/);
  assert.match(plain, /In test\/unit, delete only tests/);
  assert.doesNotMatch(plain, /sample-app|these titles/);
  assert.equal(cleanupPrompt({ flag: "f", keep: true, config: probateConfig, repo: "/r", legacyTests: [] }), cleanupPrompt({ flag: "f", keep: true, config: probateConfig, repo: "/r" }));
});

test("cleanupPrompt for an app folder inside another repository names that folder and what is outside it", () => {
  const shop = normaliseConfig({
    app: { root: "shop", src: "shop/src", test: "shop/test", approvals: "shop/flags.json", alsoSearch: ["config/default.yaml"] }
  });
  const text = cleanupPrompt({ flag: "new_cart", keep: true, config: shop, legacyTests: ["old cart total"] });
  assert.match(text, /from shop\//);
  assert.match(text, /Touch nothing outside shop\/ and config\/default\.yaml\./);
  assert.match(text, /If a failing test outside shop\/ can only be fixed outside shop\//);
  assert.match(text, /Run `node --test shop\/test\/\*\.test\.mjs`/);
  assert.match(text, /In shop\/test, delete exactly the tests with these titles/);
  assert.doesNotMatch(text, /sample-app/);
});

test("cleanupPrompt names the approver's titles for this repository too, and falls back to today's wording without them", () => {
  const text = cleanupPrompt({ flag: "new_checkout", keep: false, legacyTests: ["old checkout total"] });
  assert.match(text, /- In sample-app\/test, delete exactly the tests with these titles/);
  assert.match(text, /  - "old checkout total"/);
  assert.match(text, /\(the flag on\)/);
  assert.match(cleanupPrompt({ flag: "new_checkout", keep: false }), /delete only tests that exist solely for the legacy behaviour/);
});

test("sonarFixPrompt for another repository uses its folders and command", () => {
  const issues = [{ rule: "javascript:S1481", severity: "MINOR", message: "Remove unused variable", file: "app/fee.js", line: 3 }];
  const text = sonarFixPrompt({ file: "app/fee.js", issues, config: probateConfig, repo: "/work/probate" });
  assert.match(text, /Touch only `app\/fee\.js` and, where a test needs adjusting, its tests in test\/unit\./);
  assert.match(text, /Leave every feature flag check and config\/approvals\.json as they are\./);
  assert.match(text, /Run `node \/work\/probate\/node_modules\/runner\/run\.js` \(with NODE_PATH=\. in the environment\)/);
  assert.doesNotMatch(text, /sample-app|npm test/);
  assert.throws(() => sonarFixPrompt({ file: "sample-app/src/pricing.mjs", issues, config: probateConfig }), /only fixes files under app/);
});

test("sonarFixPrompt asks for exactly the listed issues, no behaviour change, in one file and its tests", () => {
  const issues = [
    { key: "AX-1", rule: "javascript:S1488", severity: "MINOR", message: "Immediately return this expression", file: "sample-app/src/pricing.mjs", line: 38 },
    { key: "AX-2", rule: "javascript:S1135", severity: "INFO", message: "Complete the task associated to this TODO comment.", file: "sample-app/src/pricing.mjs", line: 4 }
  ];
  const text = sonarFixPrompt({ file: "sample-app/src/pricing.mjs", issues });
  assert.match(text, /^Fix the open SonarQube issues listed below in `sample-app\/src\/pricing\.mjs`, and nothing else\./);
  assert.match(text, /- sample-app\/src\/pricing\.mjs:38 \[MINOR\] javascript:S1488: Immediately return this expression/);
  assert.match(text, /- sample-app\/src\/pricing\.mjs:4 \[INFO\] javascript:S1135: Complete the task/);
  assert.match(text, /the behaviour must not change/);
  assert.match(text, /Touch only `sample-app\/src\/pricing\.mjs` and, where a test needs adjusting, its tests in sample-app\/test/);
  assert.match(text, /Leave every feature flag check/);
  assert.match(text, /make sure every test passes/);
  assert.match(text, /No inline code: no `node -e` or `--eval`, no `\$\(\.\.\.\)` command substitution/);
  assert.match(text, /only commands you may run are `npm test`, `node --test sample-app\/test\/\*\.test\.mjs` and plain `git` commands/);
  assert.match(text, /The whole repository's tests must pass/);
  assert.doesNotMatch(text, /Previous attempt|Scout's brief|feature flag `/);

  const retried = sonarFixPrompt({ file: "sample-app/src/pricing.mjs", issues, brief: "Return directly.", failures: ["not ok 2 - prices"] });
  assert.match(retried, /## Scout's brief\nReturn directly\./);
  assert.match(retried, /## Previous attempt failed[\s\S]*not ok 2 - prices/);

  assert.throws(() => sonarFixPrompt({ file: "src/shift.mjs", issues }), /only fixes files under sample-app\/src/);
  assert.throws(() => sonarFixPrompt({ file: "sample-app/src/../../x.mjs", issues }), /only fixes files under sample-app\/src/);
  assert.throws(() => sonarFixPrompt({ file: "sample-app/src/pricing.mjs", issues: [] }), /at least one SonarQube issue/);
});

test("runTirion returns the answer of a Tirion that stopped by itself", async () => {
  const result = await runTirion({
    dir: worktree, task: "DECLINE this one", tirionBin: bin, storePath: join(root, "store-decline", "sessions.json"), timeoutMs: 30_000
  });
  assert.equal(result.status, "succeeded");
  assert.equal(result.exitCode, 0);
  assert.deepEqual(result.denials, []);
  assert.match(result.answer, /^I made no change\. The S6706 issue can't be fixed within the rules you set/);
  assert.match(result.answer, /loads that file \.\.\.$/);
  assert.ok(result.answer.length <= 1500);

  const long = await runTirion({
    dir: worktree, task: "DECLINE LONG", tirionBin: bin, storePath: join(root, "store-decline-long", "sessions.json"), timeoutMs: 30_000
  });
  assert.equal(long.answer.length, 1500);
});

test("runTirion returns the denied edit of a cancelled Tirion, with no answer", async () => {
  const result = await runTirion({
    dir: worktree, task: "DENY this one", tirionBin: bin, storePath: join(root, "store-deny", "sessions.json"), timeoutMs: 30_000
  });
  assert.equal(result.status, "failed");
  assert.equal(result.exitCode, 1);
  assert.match(result.summary, /^tirion: cancelled after 22s, 8 tool calls/);
  assert.equal(result.answer, "");
  assert.deepEqual(result.denials, [{
    tool: "apply_patch", reason: "Editing this protected content needs approval for this exact edit and its destinations."
  }]);
});
