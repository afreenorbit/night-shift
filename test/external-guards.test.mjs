import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { normaliseConfig, reviewReasons } from "../src/crew-config.mjs";
import { grepFlag, readApprovals } from "../src/crew-deps.mjs";
import { behaviourGuard, checkScope, escapeRegExp, openWorkspace, runTests, skipPattern } from "../src/git-workspace.mjs";
import { CLEANED, FLAG, LEGACY_TITLE, makeExternalRepo, TARGET_CONFIG, writeFiles } from "./helpers/external-repo.mjs";

const config = normaliseConfig(TARGET_CONFIG);

async function worktree(context) {
  const external = await makeExternalRepo(context);
  await openWorkspace({ repo: external.repo, dir: external.dir, flag: FLAG });
  return external;
}

test("the skip pattern matches the listed titles and nothing else, whatever characters they hold", () => {
  for (const character of "\\^$.*+?()[]{}|/") {
    assert.ok(new RegExp(`^${escapeRegExp(character)}$`).test(character), character);
    assert.ok(!new RegExp(`^${escapeRegExp(character)}$`).test("x"), character);
  }
  const title = "rounds (a+b) [x]? to $5 / 2|3";
  const pattern = new RegExp(skipPattern({ flag: FLAG, legacyTests: [title, "second title"] }));
  assert.ok(pattern.test(title));
  assert.ok(pattern.test(`a suite ${title}`), "a title after the suite names");
  assert.ok(pattern.test("second title"));
  assert.ok(!pattern.test("rounds aab x to 5 / 2|3"), "the characters are literal");
  assert.ok(!pattern.test(`${title} and more`), "the whole name");
  assert.ok(!pattern.test(`not${title}`), "a title, not the end of a longer word");
  assert.ok(!pattern.test("second"));

  const legacy = new RegExp(skipPattern({ flag: "old_flow" }));
  assert.ok(legacy.test("legacy behaviour (flag old_flow) keeps the old route"));
  assert.ok(!legacy.test("legacy behaviour (flag old_flow_2) keeps the old route"));
  assert.equal(skipPattern({ flag: "old_flow", legacyTests: [] }), skipPattern({ flag: "old_flow" }));
});

test("the guard skips the approver's legacy tests, runs the rest with the configured command and cleans up", async (context) => {
  const { dir } = await worktree(context);
  await writeFiles(dir, CLEANED);
  const result = await behaviourGuard({ dir, flag: FLAG, legacyTests: [LEGACY_TITLE], repo: dir, config });
  assert.equal(result.ok, true, result.output);
  assert.equal(result.ran, 2);
  assert.deepEqual(result.problems, []);
  assert.equal(existsSync(join(dir, "test", ".behaviour-guard")), false);
});

test("a failing test that is not listed still fails the guard", async (context) => {
  const { dir } = await worktree(context);
  await writeFiles(dir, CLEANED);
  for (const legacyTests of [["a title nobody wrote"], undefined]) {
    const result = await behaviourGuard({ dir, flag: FLAG, legacyTests, repo: dir, config });
    assert.equal(result.ok, false, "the legacy test is not skipped unless it is listed");
    assert.match(result.problems[0], /behaviour guard: main's own tests fail on this change/);
    assert.ok(result.problems[0].includes(LEGACY_TITLE), result.problems[0]);
  }

  await writeFiles(dir, { "app/fee.js": "exports.probateFee = (value) => value * 2;\n" });
  const changed = await behaviourGuard({ dir, flag: FLAG, legacyTests: [LEGACY_TITLE], repo: dir, config });
  assert.equal(changed.ok, false);
  assert.ok(changed.problems[0].includes("charges ten percent more"), changed.problems[0]);
});

test("the guard uses the environment of commands.guard", async (context) => {
  const { dir } = await worktree(context);
  await writeFiles(dir, CLEANED);
  const withoutEnv = normaliseConfig({ ...TARGET_CONFIG, commands: { ...TARGET_CONFIG.commands, guard: { args: TARGET_CONFIG.commands.guard.args } } });
  const result = await behaviourGuard({ dir, flag: FLAG, legacyTests: [LEGACY_TITLE], repo: dir, config: withoutEnv });
  assert.equal(result.ok, false, "NODE_PATH is what lets the tests find app/");
});

test("the scope check searches app.alsoSearch and ignores the approvals file", async (context) => {
  const { dir } = await worktree(context);
  const { "config/default.yaml": yaml, ...withoutYaml } = CLEANED;
  assert.ok(yaml);
  await writeFiles(dir, withoutYaml);
  const left = await checkScope({ dir, flag: FLAG, config });
  assert.equal(left.ok, false);
  assert.deepEqual(left.problems, [`flag ${FLAG} still appears in config/default.yaml`]);

  await writeFiles(dir, CLEANED);
  const clean = await checkScope({ dir, flag: FLAG, config });
  assert.deepEqual(clean, { ok: true, changedFiles: ["app/fee.js", "config/default.yaml", "test/unit/fee.test.js"], problems: [] });
  assert.ok((await readApprovals({ repo: dir, config })).flags.some(({ name }) => name === FLAG), "the approvals file still names the flag");
});

test("a change to the approvals file needs a person, also when the app root is the whole repository", () => {
  assert.ok(config.review.humanReviewPaths.includes("config/approvals.json"));
  const reasons = reviewReasons({ numstat: [{ added: 1, deleted: 0, path: "config/approvals.json" }] }, config.review);
  assert.deepEqual(reasons, ["changes config/approvals.json, which a person must review"]);
  assert.deepEqual(reviewReasons({ numstat: [{ added: 1, deleted: 0, path: "app/fee.js" }] }, config.review), []);
});

test("the flag search and the approvals read follow the configured paths", async (context) => {
  const { repo } = await makeExternalRepo(context);
  const hits = await grepFlag({ repo, flag: FLAG, config });
  assert.deepEqual([...new Set(hits.map((hit) => hit.split(":")[0]))], ["app/fee.js", "config/default.yaml", "test/unit/fee.test.js"]);
  const approvals = await readApprovals({ repo, config });
  assert.deepEqual(approvals.flags[0].legacyTests, [LEGACY_TITLE]);
});

test("the test command runs from the worktree, with {root} the checkout that holds node_modules", async (context) => {
  const { repo, dir } = await worktree(context);
  assert.equal(existsSync(join(dir, "node_modules")), false, "the worktree has no node_modules");
  await writeFiles(dir, CLEANED);
  const passed = await runTests({ dir, repo, config });
  assert.equal(passed.ok, true, `${passed.output} (npm test would have failed: it is not used)`);

  await writeFiles(dir, { "app/fee.js": "exports.probateFee = (value) => value * 2;\n" });
  const failed = await runTests({ dir, repo, config });
  assert.equal(failed.ok, false);
  assert.ok(failed.output.includes("charges ten percent more"), failed.output);

  await assert.rejects(runTests({ dir, config }), /needs the checkout that holds node_modules/);
});
