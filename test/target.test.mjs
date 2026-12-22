// `--target`: everything about the other repository is checked before the crew does anything. A plain folder with an
// empty `.git` directory is a checkout enough for these checks; no git command runs.
import assert from "node:assert/strict";
import { mkdir, mkdtemp, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { test } from "node:test";
import { normaliseConfig } from "../src/crew-config.mjs";
import { prepareTarget, TARGET_CONFIG_FILE } from "../src/target.mjs";

const env = { GITHUB_REPOSITORY: "acme/probate", SONAR_PROJECT_KEY: "acme_probate" };
const config = {
  app: { root: ".", src: "app", test: "test/unit", approvals: "config/approvals.json", alsoSearch: ["config/default.yaml"] },
  commands: { test: { args: ["{root}/node_modules/runner/run.js"], env: { NODE_PATH: "." } } },
  flagUsage: "The code reads a toggle as featureToggle.isEnabled(featureToggles, 'ft_x')."
};

/** `prepareTarget` with `targetsRoot` set to the folder holding the target, unless the test passes its own. */
function prepare(options) {
  const targetsRoot = "targetsRoot" in options
    ? options.targetsRoot
    : (typeof options.target === "string" && options.target.trim() ? dirname(resolve(options.target)) : tmpdir());
  return prepareTarget({ ...options, targetsRoot });
}

/** A target folder `probate` inside a fresh (real) parent folder; `configText` is the text of its night-shift.config.json (none when null), `git` adds an empty .git. */
async function makeTarget(context, { configText = JSON.stringify(config), git = true } = {}) {
  const parent = await realpath(await mkdtemp(join(tmpdir(), "night-shift-target-")));
  context.after(() => rm(parent, { force: true, recursive: true, maxRetries: 3 }));
  const root = join(parent, "probate");
  await mkdir(root);
  if (git) await mkdir(join(root, ".git"));
  if (configText !== null) await writeFile(join(root, TARGET_CONFIG_FILE), configText);
  return root;
}

test("a good target gives its root, its own validated config, the repository and the SonarQube project", async (context) => {
  const root = await makeTarget(context);
  const target = prepare({ target: root, env });
  assert.deepEqual(target, {
    root: resolve(root), config: normaliseConfig(config), githubRepository: "acme/probate", projectKey: "acme_probate"
  });
  assert.equal(target.config.app.root, ".");
  assert.deepEqual(target.config.app.alsoSearch, ["config/default.yaml"]);
  assert.deepEqual(target.config.commands.test.env, { NODE_PATH: "." });

  const padded = prepare({ target: root, env: { GITHUB_REPOSITORY: " acme/probate ", SONAR_PROJECT_KEY: " acme_probate " } });
  assert.equal(padded.githubRepository, "acme/probate");
  assert.equal(padded.projectKey, "acme_probate");
});

test("a target config that is an empty object is valid and gets today's defaults", async (context) => {
  const root = await makeTarget(context, { configText: "{}" });
  assert.deepEqual(prepare({ target: root, env }).config, normaliseConfig({}));
});

test("a missing path or a path that is not a folder is refused", async (context) => {
  for (const target of [undefined, null, "", "   ", 42]) {
    assert.throws(() => prepare({ target, env }), /--target needs the path of a git checkout/, String(target));
  }
  const root = await makeTarget(context);
  const missing = join(root, "nowhere");
  assert.throws(() => prepare({ target: missing, env, targetsRoot: root }), /--target .*nowhere is not a folder that exists/);
  assert.throws(() => prepare({ target: join(root, TARGET_CONFIG_FILE), env }), /is not a folder that exists/);
});

test("a folder name and a path to the same folder both work", async (context) => {
  const root = await makeTarget(context);
  const parent = dirname(root);
  assert.equal(prepareTarget({ target: "probate", env, targetsRoot: parent }).root, root);
  assert.equal(prepareTarget({ target: root, env, targetsRoot: parent }).root, root);
});

test("a target outside the parent folder is refused", async (context) => {
  const root = await makeTarget(context);
  const other = await makeTarget(context);
  assert.throws(() => prepareTarget({ target: root, env, targetsRoot: dirname(other) }), /is not directly inside the allowed parent folder/);
});

test("`..` and nested folders are refused", async (context) => {
  const root = await makeTarget(context);
  const parent = dirname(root);
  await mkdir(join(root, "inner"));
  assert.throws(() => prepareTarget({ target: "..", env, targetsRoot: parent }), /not a usable folder name/);
  assert.throws(() => prepareTarget({ target: join(root, ".."), env, targetsRoot: parent }), /not directly inside the allowed parent folder/);
  assert.throws(() => prepareTarget({ target: "probate/../probate", env, targetsRoot: parent }), /not directly inside the allowed parent folder/);
  assert.throws(() => prepareTarget({ target: join(root, "inner"), env, targetsRoot: parent }), /not directly inside the allowed parent folder/);
  assert.throws(() => prepareTarget({ target: "probate/inner", env, targetsRoot: parent }), /not directly inside the allowed parent folder/);
});

test("a bad folder name is refused", async (context) => {
  const root = await makeTarget(context);
  const parent = dirname(root);
  for (const target of [".hidden", "-flag", "a b", "a;b", "a$b", "a".repeat(129)]) {
    assert.throws(() => prepareTarget({ target, env, targetsRoot: parent }), /not a usable folder name/, target);
  }
});

test("a missing targetsRoot, or one that does not exist, is refused", async (context) => {
  const root = await makeTarget(context);
  for (const targetsRoot of [undefined, "", "  "]) {
    assert.throws(() => prepareTarget({ target: root, env, targetsRoot }), /needs targetsRoot/, String(targetsRoot));
  }
  assert.throws(() => prepareTarget({ target: root, env, targetsRoot: join(root, "nowhere") }), /NIGHT_SHIFT_TARGETS/);
});

test("a symbolic link as the target is refused", async (context) => {
  const root = await makeTarget(context);
  const parent = dirname(root);
  try {
    await symlink(root, join(parent, "linked"), "junction");
  } catch (error) {
    context.skip(`cannot make links here: ${error.code}`);
    return;
  }
  assert.throws(() => prepareTarget({ target: "linked", env, targetsRoot: parent }), /is a symbolic link/);
  assert.throws(() => prepareTarget({ target: join(parent, "linked"), env, targetsRoot: parent }), /is a symbolic link/);
});

test("a folder that is not a git checkout is refused", async (context) => {
  const root = await makeTarget(context, { git: false });
  assert.throws(() => prepare({ target: root, env }), /is not a git checkout \(it has no \.git\)/);
});

test("a checkout without night-shift.config.json is refused, saying where to write it", async (context) => {
  const root = await makeTarget(context, { configText: null });
  assert.throws(() => prepare({ target: root, env }), /has no night-shift\.config\.json: write the crew's scope for that repository there/);
});

test("a config that is not JSON, or not an object, is refused", async (context) => {
  const broken = await makeTarget(context, { configText: '{ "app": ' });
  assert.throws(() => prepare({ target: broken, env }), /night-shift\.config\.json is not valid JSON: /);
  for (const configText of ["[]", "null", "42", '"text"']) {
    const root = await makeTarget(context, { configText });
    assert.throws(() => prepare({ target: root, env }), /night-shift\.config\.json must hold a JSON object/, configText);
  }
});

test("a config with a bad value is refused with the file named and the reason", async (context) => {
  const bad = [
    [{ app: { root: "../elsewhere" } }, /app\.root must be a relative path inside the repository/],
    [{ app: { alsoSearch: ["/etc"] } }, /app\.alsoSearch\[0\] must be a relative path/],
    [{ app: { testFilePattern: "(" } }, /app\.testFilePattern is not a valid regular expression/],
    [{ commands: { test: { args: [] } } }, /commands\.test\.args must be a non-empty list/],
    [{ flagUsage: "two\nlines" }, /flagUsage must be one sentence on a single line/]
  ];
  for (const [value, message] of bad) {
    const root = await makeTarget(context, { configText: JSON.stringify(value) });
    assert.throws(() => prepare({ target: root, env }), (error) => {
      assert.ok(error.message.startsWith(join(root, TARGET_CONFIG_FILE)), error.message);
      assert.match(error.message, message);
      return true;
    });
  }
});

test("GITHUB_REPOSITORY and SONAR_PROJECT_KEY must both be set, never taken from this repository", async (context) => {
  const root = await makeTarget(context);
  const both = /set GITHUB_REPOSITORY and SONAR_PROJECT_KEY explicitly/i;
  assert.throws(() => prepare({ target: root, env: {} }), both);
  assert.throws(() => prepare({ target: root, env: { GITHUB_REPOSITORY: " ", SONAR_PROJECT_KEY: "" } }), both);
  assert.throws(() => prepare({ target: root, env: { GITHUB_REPOSITORY: "acme/probate" } }),
    /set SONAR_PROJECT_KEY explicitly: the crew never falls back to this repository's GitHub repository or SonarQube project/i);
  assert.throws(() => prepare({ target: root, env: { SONAR_PROJECT_KEY: "acme_probate" } }), /set GITHUB_REPOSITORY explicitly/i);
});

test("a GITHUB_REPOSITORY that is not owner/repo is refused", async (context) => {
  const root = await makeTarget(context);
  for (const GITHUB_REPOSITORY of ["probate", "a/b/c", "acme/", "/probate", "acme/..", "acme/pro bate"]) {
    assert.throws(() => prepare({ target: root, env: { ...env, GITHUB_REPOSITORY } }),
      /GITHUB_REPOSITORY is not usable: A GitHub repository must look like owner\/repo/, GITHUB_REPOSITORY);
  }
});
