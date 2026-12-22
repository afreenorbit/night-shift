// The config keys that let the crew work on another repository: their defaults, their refusals, and the helpers
// built on them (`inScope`, `searchPathspecs`, `testCommandText`).
import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_CONFIG, inScope, normaliseConfig, searchPathspecs, testCommandText } from "../src/crew-config.mjs";

const external = normaliseConfig({
  app: {
    root: ".", src: "app", test: "test/unit", approvals: "config/approvals.json",
    alsoSearch: ["config/default.yaml"], testFilePattern: String.raw`\.test\.js$`
  },
  commands: {
    test: { args: ["{root}/node_modules/runner/run.js"], env: { NODE_PATH: "." } },
    guard: { args: ["--test", "--test-skip-pattern={skip}"] }
  },
  flagUsage: "  The code reads a toggle as featureToggle.isEnabled(featureToggles, 'ft_x').  "
});

test("without the new keys the config is today's: this repository's storefront and npm test", () => {
  const config = normaliseConfig({});
  assert.equal(config.app.root, "sample-app");
  assert.deepEqual(config.app.alsoSearch, []);
  assert.equal(config.app.testFilePattern, String.raw`\.test\.m?js$`);
  assert.equal(config.commands.test, null);
  assert.equal(config.commands.guard, null);
  assert.equal(config.flagUsage, null);
  assert.deepEqual(config.app, { ...DEFAULT_CONFIG.app });
  assert.equal(testCommandText(config), "npm test");
  assert.deepEqual(searchPathspecs(config), ["sample-app/src", "sample-app/test"]);
});

test("the new keys are read, with a trimmed flagUsage and an environment that defaults to none", () => {
  assert.equal(external.app.root, ".");
  assert.deepEqual(external.app.alsoSearch, ["config/default.yaml"]);
  assert.equal(external.app.testFilePattern, String.raw`\.test\.js$`);
  assert.deepEqual(external.commands.test, { args: ["{root}/node_modules/runner/run.js"], env: { NODE_PATH: "." } });
  assert.deepEqual(external.commands.guard, { args: ["--test", "--test-skip-pattern={skip}"], env: {} });
  assert.equal(external.flagUsage, "The code reads a toggle as featureToggle.isEnabled(featureToggles, 'ft_x').");
  assert.ok(external.review.humanReviewPaths.includes("config/approvals.json"), "the approvals file always needs a person");
  assert.equal(normaliseConfig({ app: { alsoSearch: null } }).app.alsoSearch.length, 0);
  assert.equal(normaliseConfig({ app: { alsoSearch: ["./config//default.yaml", "docs/"] } }).app.alsoSearch.join(","), "config/default.yaml,docs");
});

test("the commands are copied, not shared with the raw config", () => {
  const raw = { commands: { test: { args: ["run.js"], env: { A: "1" } } } };
  const config = normaliseConfig(raw);
  raw.commands.test.args.push("--late");
  raw.commands.test.env.B = "2";
  assert.deepEqual(config.commands.test, { args: ["run.js"], env: { A: "1" } });
});

test("a bad app.root, app.alsoSearch or app.testFilePattern is refused", () => {
  for (const root of ["../elsewhere", "a/../b", "/abs", "C:/abs", "C:\\abs", "", "  ", 3]) {
    assert.throws(() => normaliseConfig({ app: { root } }), /app\.root must be a relative path inside the repository/, String(root));
  }
  assert.equal(normaliseConfig({ app: { root: "." } }).app.root, ".");
  assert.equal(normaliseConfig({ app: { root: "./" } }).app.root, ".");
  for (const key of ["src", "test", "approvals"]) {
    assert.throws(() => normaliseConfig({ app: { root: ".", [key]: "." } }), new RegExp(`app\\.${key} must be a relative path`), key);
  }
  assert.throws(() => normaliseConfig({ app: { alsoSearch: "config/default.yaml" } }), /app\.alsoSearch must be a list of paths/);
  for (const entry of ["../x", "config/../../x", "/etc/passwd", "C:\\x", "", 7, null]) {
    assert.throws(() => normaliseConfig({ app: { alsoSearch: ["ok", entry] } }), /app\.alsoSearch\[1\] must be a relative path inside the repository/, String(entry));
  }
  for (const testFilePattern of ["(", "[", "*", "a{2,1}", "", 7]) {
    assert.throws(() => normaliseConfig({ app: { testFilePattern } }), /app\.testFilePattern must be a regular expression as text|app\.testFilePattern is not a valid regular expression/, String(testFilePattern));
  }
  assert.throws(() => normaliseConfig({ app: { testFilePattern: "(" } }), /is not a valid regular expression \(.+\): "\("/);
});

test("a bad commands.test or commands.guard is refused, whichever way it is wrong", () => {
  for (const key of ["test", "guard"]) {
    const refuse = (value, message) => assert.throws(() => normaliseConfig({ commands: { [key]: value } }), message, JSON.stringify(value));
    refuse("npm test", new RegExp(`commands\\.${key} must be an object with "args"`));
    refuse(["npm", "test"], new RegExp(`commands\\.${key} must be an object with "args"`));
    refuse({}, new RegExp(`commands\\.${key}\\.args must be a non-empty list of non-empty strings`));
    refuse({ args: [] }, /args must be a non-empty list of non-empty strings/);
    refuse({ args: "run.js" }, /args must be a non-empty list of non-empty strings/);
    refuse({ args: ["run.js", ""] }, /args must be a non-empty list of non-empty strings/);
    refuse({ args: ["run.js", 3] }, /args must be a non-empty list of non-empty strings/);
    refuse({ args: ["run.js"], env: "NODE_PATH=." }, new RegExp(`commands\\.${key}\\.env must map variable names to text`));
    refuse({ args: ["run.js"], env: ["NODE_PATH"] }, /env must map variable names to text/);
    refuse({ args: ["run.js"], env: { "NODE PATH": "." } }, /env must map variable names to text/);
    refuse({ args: ["run.js"], env: { "1A": "." } }, /env must map variable names to text/);
    refuse({ args: ["run.js"], env: { A: 1 } }, /env must map variable names to text/);
    refuse({ args: ["run.js"], env: null }, /env must map variable names to text/);
    assert.equal(normaliseConfig({ commands: { [key]: null } }).commands[key], null);
  }
});

test("a bad flagUsage is refused", () => {
  for (const flagUsage of ["", "   ", "two\nlines", "one\r\nline", 5, ["a"], {}]) {
    assert.throws(() => normaliseConfig({ flagUsage }), /flagUsage must be one sentence on a single line/, JSON.stringify(flagUsage));
  }
  assert.equal(normaliseConfig({ flagUsage: null }).flagUsage, null);
});

test("the old refusals still hold with the new keys present", () => {
  assert.throws(() => normaliseConfig({ app: { root: "shop", src: "shop/src", test: "tests", approvals: "shop/flags.json" } }), /app\.test must be inside app\.root/);
  assert.throws(() => normaliseConfig({ app: { src: "../x" } }), /app\.src must be a relative path inside the repository/);
  assert.throws(() => normaliseConfig({ review: { maxChangedFiles: -1 } }), /whole number/);
});

test("inScope: inside app.root or app.alsoSearch, and not a folder that only starts with the same letters", () => {
  assert.ok(inScope("app/fee.js", external));
  assert.ok(inScope("README.md", external), "app.root '.' holds the whole repository");
  const shop = normaliseConfig({
    app: { root: "shop", src: "shop/src", test: "shop/test", approvals: "shop/flags.json", alsoSearch: ["config/default.yaml", "docs"] }
  });
  assert.ok(inScope("shop/src/a.js", shop));
  assert.ok(inScope("shop", shop));
  assert.ok(inScope("config/default.yaml", shop), "an alsoSearch file");
  assert.ok(inScope("docs/guide/a.md", shop), "a file below an alsoSearch folder");
  assert.ok(!inScope("shopping/a.js", shop), "a folder that only starts with 'shop'");
  assert.ok(!inScope("docs-old/a.md", shop));
  assert.ok(!inScope("config/other.yaml", shop), "only the listed file, not its folder");
  assert.ok(!inScope("config/default.yaml.bak", shop));
  assert.ok(!inScope("package.json", shop));
  assert.ok(inScope("sample-app/src/a.mjs"), "the default config's own scope");
  assert.ok(!inScope("config/default.yaml"));
});

test("searchPathspecs: src, test and alsoSearch, with the approvals file excluded only when a searched path holds it", () => {
  assert.deepEqual(searchPathspecs(external), ["app", "test/unit", "config/default.yaml"]);
  const folder = normaliseConfig({ app: { root: ".", src: "src", test: "test", approvals: "src/flags.json" } });
  assert.deepEqual(searchPathspecs(folder), ["src", "test", ":(exclude)src/flags.json"]);
  const extra = normaliseConfig({ app: { root: ".", src: "app", test: "test", approvals: "config/approvals.json", alsoSearch: ["config"] } });
  assert.deepEqual(searchPathspecs(extra), ["app", "test", "config", ":(exclude)config/approvals.json"]);
  const exact = normaliseConfig({ app: { root: ".", src: "app", test: "test", approvals: "flags.json", alsoSearch: ["flags.json"] } });
  assert.deepEqual(searchPathspecs(exact), ["app", "test", "flags.json", ":(exclude)flags.json"]);
});

test("testCommandText: npm test by default, else node with the arguments, {root} replaced and spaces quoted", () => {
  assert.equal(testCommandText(normaliseConfig({})), "npm test");
  assert.equal(testCommandText(external), "node {root}/node_modules/runner/run.js");
  assert.equal(testCommandText(external, "/work/probate"), "node /work/probate/node_modules/runner/run.js");
  const spaced = normaliseConfig({ commands: { test: { args: ["{root}/run.js", "--grep", "two words"] } } });
  assert.equal(testCommandText(spaced, "/my repo"), 'node "/my repo/run.js" --grep "two words"');
  const dollar = normaliseConfig({ commands: { test: { args: ["{root}/{root}.js"] } } });
  assert.equal(testCommandText(dollar, "/a$&b"), "node /a$&b//a$&b.js");
});
