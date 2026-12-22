// The crew's scope and review rules, from night-shift.config.json at the repository root. Every path the crew
// reads or changes comes from here, so pointing the crew at another app is a config change, not a code change.
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const DEFAULT_CONFIG = Object.freeze({
  app: {
    root: "sample-app", src: "sample-app/src", test: "sample-app/test", approvals: "sample-app/flags/approvals.json",
    alsoSearch: [], testFilePattern: String.raw`\.test\.m?js$`
  },
  review: {
    maxChangedFiles: 6, maxChangedLines: 150,
    humanReviewPaths: ["sample-app/flags/", "package.json", ".github/", "sonar-project.properties"],
    deletedFilesNeedReview: true
  },
  merge: { requireUpToDateWithMain: true, maxRefreshes: 1 },
  commands: { test: null, guard: null },
  flagUsage: null
});

/** `path` without its trailing slashes. A loop, because the regex for this backtracks super-linearly. */
export function stripTrailingSlashes(path) {
  let end = path.length;
  while (path[end - 1] === "/") end -= 1;
  return path.slice(0, end);
}

/** A path inside the repository, with `/` separators and no empty or `.` parts. Only `allowRoot` accepts `.` itself. */
function relativePath(value, name, { allowRoot = false } = {}) {
  const refuse = () => new TypeError(`night-shift.config.json: ${name} must be a relative path inside the repository, got ${JSON.stringify(value)}`);
  if (typeof value !== "string" || !value.trim()) throw refuse();
  const slashed = value.replace(/\\/g, "/");
  if (slashed.startsWith("/") || /^[A-Za-z]:/.test(slashed) || slashed.split("/").includes("..")) throw refuse();
  const clean = slashed.split("/").filter((part) => part !== "" && part !== ".").join("/");
  if (clean === "") {
    if (allowRoot) return ".";
    throw refuse();
  }
  return clean;
}

function pathList(value, name) {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) throw new TypeError(`night-shift.config.json: ${name} must be a list of paths, got ${JSON.stringify(value)}`);
  return value.map((path, index) => relativePath(path, `${name}[${index}]`));
}

function patternSource(value, name) {
  if (typeof value !== "string" || !value) {
    throw new TypeError(`night-shift.config.json: ${name} must be a regular expression as text, got ${JSON.stringify(value)}`);
  }
  try {
    new RegExp(value).test("");
  } catch (error) {
    throw new TypeError(`night-shift.config.json: ${name} is not a valid regular expression (${error.message}): ${JSON.stringify(value)}`);
  }
  return value;
}

const envNamePattern = /^[A-Za-z_][A-Za-z0-9_]*$/;

/** `{ args, env }` for a command the crew runs with this Node binary and no shell, or null when the default applies. */
function commandOf(value, name) {
  if (value === undefined || value === null) return null;
  if (typeof value !== "object" || Array.isArray(value)) {
    throw new TypeError(`night-shift.config.json: ${name} must be an object with "args" and optionally "env", got ${JSON.stringify(value)}`);
  }
  const { args, env = {} } = value;
  if (!Array.isArray(args) || args.length === 0 || args.some((arg) => typeof arg !== "string" || arg === "")) {
    throw new TypeError(`night-shift.config.json: ${name}.args must be a non-empty list of non-empty strings, got ${JSON.stringify(args)}`);
  }
  const entries = typeof env === "object" && env !== null && !Array.isArray(env) ? Object.entries(env) : null;
  if (!entries || entries.some(([key, text]) => !envNamePattern.test(key) || typeof text !== "string")) {
    throw new TypeError(`night-shift.config.json: ${name}.env must map variable names to text, got ${JSON.stringify(env)}`);
  }
  return { args: [...args], env: Object.fromEntries(entries) };
}

function usageOf(value) {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string" || !value.trim() || /[\r\n]/.test(value)) {
    throw new TypeError(`night-shift.config.json: flagUsage must be one sentence on a single line, got ${JSON.stringify(value)}`);
  }
  return value.trim();
}

/** Whether `path` is `folder` or below it; the repository root `.` holds everything. */
export function isInside(path, folder) {
  return folder === "." || path === folder || path.startsWith(`${folder}/`);
}

function positive(value, name) {
  if (!Number.isInteger(value) || value < 0) throw new TypeError(`night-shift.config.json: ${name} must be a whole number, got ${value}`);
  return value;
}

/**
 * `rules` plus the approvals file when no rule covers it: a change to the file that approves flags always needs a
 * person, also when `app.root` is the whole repository and the file is inside it.
 */
function withApprovals(rules, approvals) {
  const covered = rules.some((rule) => (rule.endsWith("/") ? approvals.startsWith(rule) : approvals === rule));
  return covered ? rules : [...rules, approvals];
}

/** Merges `raw` over the defaults and validates it. Throws on a bad value: a crew with an unclear scope must not start. */
export function normaliseConfig(raw = {}) {
  const app = { ...DEFAULT_CONFIG.app, ...(raw.app ?? {}) };
  const review = { ...DEFAULT_CONFIG.review, ...(raw.review ?? {}) };
  const merge = { ...DEFAULT_CONFIG.merge, ...(raw.merge ?? {}) };
  const commands = { ...DEFAULT_CONFIG.commands, ...(raw.commands ?? {}) };
  const config = {
    app: {
      root: relativePath(app.root, "app.root", { allowRoot: true }),
      src: relativePath(app.src, "app.src"),
      test: relativePath(app.test, "app.test"),
      approvals: relativePath(app.approvals, "app.approvals"),
      alsoSearch: pathList(app.alsoSearch, "app.alsoSearch"),
      testFilePattern: patternSource(app.testFilePattern, "app.testFilePattern")
    },
    review: {
      maxChangedFiles: positive(review.maxChangedFiles, "review.maxChangedFiles"),
      maxChangedLines: positive(review.maxChangedLines, "review.maxChangedLines"),
      humanReviewPaths: withApprovals(
        (review.humanReviewPaths ?? []).map((path, index) => relativePath(path, `review.humanReviewPaths[${index}]`) +
          (String(path).endsWith("/") ? "/" : "")), relativePath(app.approvals, "app.approvals")),
      deletedFilesNeedReview: review.deletedFilesNeedReview !== false
    },
    merge: { requireUpToDateWithMain: merge.requireUpToDateWithMain !== false, maxRefreshes: positive(merge.maxRefreshes, "merge.maxRefreshes") },
    commands: { test: commandOf(commands.test, "commands.test"), guard: commandOf(commands.guard, "commands.guard") },
    flagUsage: usageOf(raw.flagUsage)
  };
  for (const key of ["src", "test", "approvals"]) {
    if (!isInside(config.app[key], config.app.root)) {
      throw new TypeError(`night-shift.config.json: app.${key} must be inside app.root (${config.app.root})`);
    }
  }
  return config;
}

export function loadCrewConfig(path = fileURLToPath(new URL("../night-shift.config.json", import.meta.url))) {
  if (!existsSync(path)) return normaliseConfig({});
  return normaliseConfig(JSON.parse(readFileSync(path, "utf8")));
}

export const CONFIG = loadCrewConfig();

/**
 * Makes `config` (from `normaliseConfig`) the crew's config, in place, so every module that imports CONFIG sees it.
 * The CLI calls this once, before the crew starts, when `--target` points at another repository's own config.
 */
export function useCrewConfig(config) {
  return Object.assign(CONFIG, config);
}

/** The folders and files the flag is searched in, and must disappear from: src, test and `app.alsoSearch`. */
export function searchPaths(config = CONFIG) {
  const { src, test, alsoSearch } = config.app;
  return [src, test, ...alsoSearch];
}

/** `searchPaths` as git pathspecs: `app.approvals` names every flag and is never searched, even inside a searched folder. */
export function searchPathspecs(config = CONFIG) {
  const { approvals } = config.app;
  const paths = searchPaths(config);
  return paths.some((path) => isInside(approvals, path)) ? [...paths, `:(exclude)${approvals}`] : paths;
}

/** Whether a changed file is one the crew may change: inside `app.root`, or in `app.alsoSearch` (never the approvals file). */
export function inScope(path, config = CONFIG) {
  const { root, alsoSearch, approvals } = config.app;
  return isInside(path, root) || (path !== approvals && alsoSearch.some((entry) => isInside(path, entry)));
}

/** The allowed area for messages: `sample-app/`, or `sample-app/ and config/default.yaml` with `app.alsoSearch`. */
export function scopeLabel(config = CONFIG) {
  const { root, alsoSearch } = config.app;
  return [root === "." ? "the repository" : `${root}/`, ...alsoSearch].join(" and ");
}

/** The app as the Scout's instructions name it: `sample-app/ storefront` by default, else `<root>/ code` or the repository. */
export function appLabel(config = CONFIG) {
  const { root } = config.app;
  if (root === DEFAULT_CONFIG.app.root) return `${root}/ storefront`;
  return root === "." ? "repository" : `${root}/ code`;
}

/** A test's file-name filter, from `app.testFilePattern`. */
export function testFileFilter(config = CONFIG) {
  return new RegExp(config.app.testFilePattern);
}

/** The test command as people read it: `npm test`, or `node <args>` (with `{root}` replaced when `repo` is given). */
export function testCommandText(config = CONFIG, repo) {
  const command = config.commands.test;
  if (!command) return "npm test";
  const shown = command.args.map((arg) => (repo === undefined ? arg : arg.replaceAll("{root}", () => repo)));
  return `node ${shown.map((arg) => (/\s/.test(arg) ? JSON.stringify(arg) : arg)).join(" ")}`;
}

/**
 * Why a change needs a person before it merges, from `git diff --numstat` rows `{ added, deleted, path }` and
 * the deleted paths: too many files or lines, a path on the review list, or a whole file deleted. [] when none.
 */
export function reviewReasons({ numstat, deletedPaths = [] }, review = CONFIG.review) {
  const reasons = [];
  const lines = numstat.reduce((sum, row) => sum + (Number(row.added) || 0) + (Number(row.deleted) || 0), 0);
  if (numstat.length > review.maxChangedFiles) reasons.push(`${numstat.length} files changed (more than ${review.maxChangedFiles})`);
  if (lines > review.maxChangedLines) reasons.push(`${lines} lines changed (more than ${review.maxChangedLines})`);
  const listed = numstat.map((row) => row.path).filter((path) =>
    review.humanReviewPaths.some((rule) => rule.endsWith("/") ? path.startsWith(rule) : path === rule));
  if (listed.length) reasons.push(`changes ${listed.join(", ")}, which a person must review`);
  if (review.deletedFilesNeedReview && deletedPaths.length) reasons.push(`deletes ${deletedPaths.join(", ")}`);
  return reasons;
}
