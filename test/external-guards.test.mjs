import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { isAbsolute, join, resolve } from "node:path";
import { test } from "node:test";
import { normaliseConfig, reviewReasons } from "../src/crew-config.mjs";
import { grepFlag, readApprovals } from "../src/crew-deps.mjs";
import { behaviourGuard, checkScope, defaultRun, escapeRegExp, openWorkspace, runTests, skipPattern } from "../src/git-workspace.mjs";
import { CLEANED, FLAG, LEGACY_TITLE, makeExternalRepo, TARGET_CONFIG, writeFiles } from "./helpers/external-repo.mjs";

const config = normaliseConfig(TARGET_CONFIG);

async function worktree(context) {
  return worktreeWith(context, {});
}

async function worktreeWith(context, files) {
  const external = await makeExternalRepo(context, { files });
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

test("the guard passes the test files relative to the worktree, with forward slashes, in order", async (context) => {
  const { dir } = await worktree(context);
  await writeFiles(dir, CLEANED);
  const calls = [];
  const run = async (cmd, args, options) => {
    if (cmd !== process.execPath) return defaultRun(cmd, args, options);
    calls.push({ args, options });
    return { stdout: "# pass 2", stderr: "" };
  };
  const result = await behaviourGuard({ dir, flag: FLAG, legacyTests: [LEGACY_TITLE], repo: dir, config, run });
  assert.equal(result.ok, true);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].options.cwd, dir);
  const files = calls[0].args.filter((arg) => !arg.startsWith("--"));
  assert.deepEqual(files, ["test/.behaviour-guard/fee.test.js", "test/.behaviour-guard/notice.test.js"]);
  assert.ok(files.every((file) => !isAbsolute(file) && !file.includes("\\")));
});

test("the guard runs 300 test files in nested folders, which absolute paths would not fit on a Windows command line", async (context) => {
  const nested = (index) => `test/unit/group-${String(index % 12).padStart(2, "0")}/section-${index}-with-a-long-folder-name-for-nesting/case-${index}.test.js`;
  const plain = "// passes: a test file that exits with 0\n";
  // Sorted first, so that its name is far from the end of the output. It fails only when the environment says so.
  const early = "test/unit/aaa-early/breaks-when-asked.test.js";
  const files = {
    // The seed's two test files use node:test, which the one-process runner below does not need.
    "test/unit/fee.test.js": plain,
    "test/unit/notice.test.js": plain,
    [early]: "if (process.env.GUARD_BREAK) throw new Error('broken on purpose');\n"
  };
  for (let index = 0; index < 300; index += 1) files[nested(index)] = plain;
  const { dir } = await worktreeWith(context, files);
  // One process for all the files: requires each in order and prints TAP, exits 1 when one failed.
  await writeFiles(dir, {
    "guard-runner.cjs": [
      'const { resolve } = require("node:path");',
      "let number = 0;",
      "let failed = 0;",
      'console.log("TAP version 13");',
      "for (const file of process.argv.slice(2)) {",
      "  number += 1;",
      "  try {",
      "    require(resolve(file));",
      "    console.log(`ok ${number} - ${file}`);",
      "  } catch (error) {",
      "    failed += 1;",
      "    console.log(`not ok ${number} - ${file}`);",
      "    console.log(`  ---\\n  error: ${JSON.stringify(String(error.message))}\\n  ...`);",
      "  }",
      "}",
      "console.log(`1..${number}`);",
      "process.exitCode = failed > 0 ? 1 : 0;",
      ""
    ].join("\n")
  });
  const guardConfig = (env) => normaliseConfig({ ...TARGET_CONFIG, commands: { ...TARGET_CONFIG.commands, guard: { args: ["guard-runner.cjs"], env } } });
  const guarded = [];
  const run = async (cmd, args, options) => {
    if (cmd === process.execPath) guarded.push(args);
    // The files as main has them, without starting git once for each of the 303.
    const file = args.includes("show") ? args.at(-1).slice(args.at(-1).indexOf(":") + 1) : null;
    if (file !== null && Object.hasOwn(files, file)) return { stdout: files[file], stderr: "" };
    return defaultRun(cmd, args, options);
  };

  const passed = await behaviourGuard({ dir, flag: FLAG, repo: dir, config: guardConfig({}), run });
  assert.equal(passed.ok, true, passed.output);
  assert.equal(passed.ran, 303);
  assert.deepEqual(passed.problems, []);
  assert.equal(existsSync(join(dir, "test", ".behaviour-guard")), false);

  const tests = guarded[0].slice(1);
  assert.equal(tests.length, 303);
  const length = (paths) => paths.reduce((sum, path) => sum + path.length + 1, 0);
  assert.ok(length(tests.map((file) => resolve(dir, file))) > 32_767, "the absolute paths would not fit on a Windows command line");
  assert.ok(length(tests) < 32_767, "the relative paths fit");

  const failed = await behaviourGuard({ dir, flag: FLAG, repo: dir, config: guardConfig({ GUARD_BREAK: "1" }), run });
  assert.equal(failed.ok, false);
  assert.equal(failed.ran, 303);
  assert.match(failed.problems[0], /main's own tests fail on this change/);
  const name = "test/.behaviour-guard/aaa-early/breaks-when-asked.test.js";
  assert.ok(failed.problems[0].includes(name), failed.problems[0]);
  assert.ok(!failed.output.includes(name), "the output is cut to its last characters, the name is not in it");
});

test("a guard that could not start says so and still fails; a run that started and failed reads as before", async (context) => {
  const { dir } = await worktree(context);
  await writeFiles(dir, CLEANED);
  const guardWith = (error) => behaviourGuard({
    dir, flag: FLAG, legacyTests: [LEGACY_TITLE], repo: dir, config,
    run: async (cmd, args, options) => {
      if (cmd !== process.execPath) return defaultRun(cmd, args, options);
      throw error;
    }
  });
  const spawnErrors = [
    Object.assign(new Error("spawn ENAMETOOLONG"), { code: "ENAMETOOLONG", syscall: "spawn", errno: -4064 }),
    Object.assign(new Error("spawn nonexistent-prog-xyz ENOENT"), { code: "ENOENT", syscall: "spawn nonexistent-prog-xyz", errno: -4058 }),
    Object.assign(new Error("spawn E2BIG"), { code: "E2BIG", syscall: "spawn", errno: -7 }),
    Object.assign(new Error("spawn node ENOENT"), { code: "ENOENT", syscall: "spawn C:\\Program Files\\nodejs\\node.exe" })
  ];
  for (const error of spawnErrors) {
    const result = await guardWith(error);
    assert.equal(result.ok, false, error.message);
    assert.deepEqual(result.problems, [`behaviour guard could not run: ${error.message}`]);
    assert.doesNotMatch(result.problems[0], /own tests fail/);
  }

  const tap = "TAP version 13\nnot ok 1 - charges ten percent more\n";
  const started = [
    Object.assign(new Error("Command failed"), { code: 1, killed: false, signal: null, stdout: tap }),
    Object.assign(new Error("timed out"), { code: null, killed: true, signal: "SIGTERM", stdout: tap }),
    Object.assign(new Error("maxBuffer exceeded"), { code: "ERR_CHILD_PROCESS_STDIO_MAXBUFFER", stdout: tap }),
    Object.assign(new Error("tests failed"), { stdout: tap })
  ];
  for (const error of started) {
    const result = await guardWith(error);
    assert.equal(result.ok, false, error.message);
    assert.equal(result.problems.length, 1);
    assert.match(result.problems[0], /^behaviour guard: main's own tests fail on this change \(charges ten percent more\)\. /);
  }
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
