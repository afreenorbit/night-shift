// The crew's scope and review rules, from night-shift.config.json at the repository root. Every path the crew
// reads or changes comes from here, so pointing the crew at another app is a config change, not a code change.
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const DEFAULT_CONFIG = Object.freeze({
  app: { root: "sample-app", src: "sample-app/src", test: "sample-app/test", approvals: "sample-app/flags/approvals.json" },
  review: {
    maxChangedFiles: 6, maxChangedLines: 150,
    humanReviewPaths: ["sample-app/flags/", "package.json", ".github/", "sonar-project.properties"],
    deletedFilesNeedReview: true
  },
  merge: { requireUpToDateWithMain: true, maxRefreshes: 1 }
});

/** `path` without its trailing slashes. A loop, because the regex for this backtracks super-linearly. */
export function stripTrailingSlashes(path) {
  let end = path.length;
  while (path[end - 1] === "/") end -= 1;
  return path.slice(0, end);
}

function relativePath(value, name) {
  if (typeof value !== "string" || !value.trim() || value.startsWith("/") || /^[A-Za-z]:/.test(value) ||
    value.split(/[\\/]/).includes("..")) {
    throw new TypeError(`night-shift.config.json: ${name} must be a relative path inside the repository, got ${JSON.stringify(value)}`);
  }
  return stripTrailingSlashes(value.replace(/\\/g, "/"));
}

function positive(value, name) {
  if (!Number.isInteger(value) || value < 0) throw new TypeError(`night-shift.config.json: ${name} must be a whole number, got ${value}`);
  return value;
}

/** Merges `raw` over the defaults and validates it. Throws on a bad value: a crew with an unclear scope must not start. */
export function normaliseConfig(raw = {}) {
  const app = { ...DEFAULT_CONFIG.app, ...(raw.app ?? {}) };
  const review = { ...DEFAULT_CONFIG.review, ...(raw.review ?? {}) };
  const merge = { ...DEFAULT_CONFIG.merge, ...(raw.merge ?? {}) };
  const config = {
    app: Object.fromEntries(Object.entries(app).map(([key, value]) => [key, relativePath(value, `app.${key}`)])),
    review: {
      maxChangedFiles: positive(review.maxChangedFiles, "review.maxChangedFiles"),
      maxChangedLines: positive(review.maxChangedLines, "review.maxChangedLines"),
      humanReviewPaths: (review.humanReviewPaths ?? []).map((path, index) => relativePath(path, `review.humanReviewPaths[${index}]`) +
        (String(path).endsWith("/") ? "/" : "")),
      deletedFilesNeedReview: review.deletedFilesNeedReview !== false
    },
    merge: { requireUpToDateWithMain: merge.requireUpToDateWithMain !== false, maxRefreshes: positive(merge.maxRefreshes, "merge.maxRefreshes") }
  };
  for (const key of ["src", "test", "approvals"]) {
    if (!`${config.app[key]}/`.startsWith(`${config.app.root}/`)) {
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
