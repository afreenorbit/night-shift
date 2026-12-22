// A small CommonJS app laid out like a real Express service (app/, test/unit/, config/, an approvals file with
// `legacyTests`), as a temporary git repository with a local bare remote: no network, no real model.
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defaultRun } from "../../src/git-workspace.mjs";

// Commits in the temporary repositories need an identity; set it for this test process only.
Object.assign(process.env, {
  GIT_AUTHOR_NAME: "Night Shift Test", GIT_AUTHOR_EMAIL: "night-shift@example.invalid",
  GIT_COMMITTER_NAME: "Night Shift Test", GIT_COMMITTER_EMAIL: "night-shift@example.invalid"
});

export const FLAG = "ft_probate_fee_increase_2026";
export const OTHER_FLAG = "ft_paper_notice";
/** The one test that checks only the behaviour being removed; the approver names it, so the guard skips it. */
export const LEGACY_TITLE = "charges the old fee when the increase is switched off";

/** The target's own night-shift.config.json. `{root}` is the checkout, where node_modules (the runner) live. */
export const TARGET_CONFIG = {
  app: {
    root: ".", src: "app", test: "test/unit", approvals: "config/approvals.json",
    alsoSearch: ["config/default.yaml"], testFilePattern: String.raw`\.test\.js$`
  },
  commands: {
    test: { args: ["{root}/node_modules/runner/run.js"], env: { NODE_PATH: "." } },
    guard: { args: ["--test", "--test-reporter=tap", "--test-skip-pattern={skip}"], env: { NODE_PATH: "." } }
  },
  flagUsage: "The code reads a toggle as featureToggle.isEnabled(featureToggles, 'ft_x'); the toggles are set in config/default.yaml."
};

const state = (enabled) => ({ enabled, segmentOverrides: 0, identityOverrides: 0 });

export const APPROVALS = {
  environments: ["staging", "production"],
  flags: [
    {
      name: FLAG, type: "boolean", retirementApproved: true, approvedAfterMinutes: 0, legacyTests: [LEGACY_TITLE],
      states: { staging: state(true), production: state(true) }
    },
    {
      name: OTHER_FLAG, type: "boolean", retirementApproved: false, approvedAfterMinutes: null,
      states: { staging: state(false), production: state(false) }
    }
  ]
};

const feeSource = `const featureToggle = require("./featureToggle");
const loadToggles = require("./toggles");

exports.probateFee = function probateFee(value, featureToggles = loadToggles()) {
  if (featureToggle.isEnabled(featureToggles, "${FLAG}")) return (value * 110) / 100;
  return value;
};
`;

const feeTest = `const assert = require("node:assert/strict");
const { test } = require("node:test");
const { probateFee } = require("app/fee");

test("charges ten percent more", () => assert.equal(probateFee(100), 110));
`;

const legacyFeeTest = `
test("${LEGACY_TITLE}", () => {
  assert.equal(probateFee(100, { ${FLAG}: false }), 100);
});
`;

/** The files of the fixture app on main. */
export const SEED = {
  ".gitignore": "node_modules/\n",
  "package.json": `${JSON.stringify({ name: "probate", private: true, scripts: { test: "echo npm test must not run && exit 1" } })}\n`,
  "night-shift.config.json": `${JSON.stringify(TARGET_CONFIG, null, 2)}\n`,
  "config/approvals.json": `${JSON.stringify(APPROVALS, null, 2)}\n`,
  "config/default.yaml": `featureToggles:\n  ${FLAG}: true\n  ${OTHER_FLAG}: false\n`,
  "app/featureToggle.js": "exports.isEnabled = (featureToggles, name) => featureToggles[name] === true;\n",
  "app/toggles.js": `const { readFileSync } = require("node:fs");
const { join } = require("node:path");

module.exports = function loadToggles(file = join(__dirname, "..", "config", "default.yaml")) {
  const toggles = {};
  for (const line of readFileSync(file, "utf8").split("\\n")) {
    const [name, value] = line.trim().split(": ");
    if (value === "true" || value === "false") toggles[name] = value === "true";
  }
  return toggles;
};
`,
  "app/fee.js": feeSource,
  "app/notice.js": `const featureToggle = require("./featureToggle");
const loadToggles = require("./toggles");

exports.notice = function notice(featureToggles = loadToggles()) {
  return featureToggle.isEnabled(featureToggles, "${OTHER_FLAG}") ? "post" : "email";
};
`,
  "test/unit/fee.test.js": feeTest + legacyFeeTest,
  "test/unit/notice.test.js": `const assert = require("node:assert/strict");
const { test } = require("node:test");
const { notice } = require("app/notice");

test("sends an email notice by default", () => assert.equal(notice(), "email"));
test("sends a paper notice when the toggle is on", () => assert.equal(notice({ ${OTHER_FLAG}: true }), "post"));
`
};

/** What a correct retirement of FLAG (kept on) leaves: the check, the toggle and the legacy test are gone. */
export const CLEANED = {
  "app/fee.js": "exports.probateFee = function probateFee(value) {\n  return (value * 110) / 100;\n};\n",
  "config/default.yaml": `featureToggles:\n  ${OTHER_FLAG}: false\n`,
  "test/unit/fee.test.js": feeTest
};

/**
 * The test runner the target's config names. It lives in the checkout's node_modules (ignored by git), so the
 * worktree has no copy of it: only `{root}` reaches it. It runs the unit tests of the folder it is started in.
 */
const RUNNER = `const { spawnSync } = require("node:child_process");
const { readdirSync } = require("node:fs");

const files = readdirSync("test/unit").filter((name) => name.endsWith(".test.js")).map((name) => "test/unit/" + name);
const result = spawnSync(process.execPath, ["--test", ...files], { stdio: "inherit", env: process.env });
process.exit(result.status ?? 1);
`;

export async function git(cwd, ...args) {
  return String((await defaultRun("git", args, { cwd })).stdout).trim();
}

export async function writeFiles(root, files) {
  for (const [path, text] of Object.entries(files)) {
    await mkdir(join(root, path, ".."), { recursive: true });
    await writeFile(join(root, path), text);
  }
}

/**
 * `{ root, remote, repo, dir }`: `repo` is the target checkout (a clone of the bare `remote`, with the runner in its
 * node_modules), `dir` is where a flag's worktree goes. `files` replaces or adds files on main.
 */
export async function makeExternalRepo(context, { files = {} } = {}) {
  const root = await mkdtemp(join(tmpdir(), "night-shift-external-"));
  context.after(() => rm(root, { force: true, recursive: true, maxRetries: 3 }));
  const remote = join(root, "remote.git");
  const seed = join(root, "seed");
  const repo = join(root, "repo");
  await git(root, "init", "-b", "main", seed);
  await writeFiles(seed, { ...SEED, ...files });
  await git(seed, "add", "-A");
  await git(seed, "commit", "-m", "seed");
  // The remote is filled by cloning, not pushing, so the fixture needs no push transport.
  await git(root, "clone", "--bare", seed, remote);
  await git(root, "clone", remote, repo);
  await writeFiles(repo, { "node_modules/runner/run.js": RUNNER });
  return { root, remote, repo, dir: join(root, "work") };
}
