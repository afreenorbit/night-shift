// `--target <path>`: the crew works on another repository's checkout. Everything it needs to know about that
// repository is checked here, before the crew does anything, so a wrong path or a missing setting stops it at once.
import { existsSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { normaliseConfig } from "./crew-config.mjs";
import { parseRepository } from "./github-checks.mjs";

export const TARGET_CONFIG_FILE = "night-shift.config.json";

/** The settings a target must give explicitly: the crew never falls back to this repository's defaults for them. */
const REQUIRED_ENV = ["GITHUB_REPOSITORY", "SONAR_PROJECT_KEY"];

function isFolder(path) {
  return existsSync(path) && statSync(path).isDirectory();
}

function readTargetConfig(root) {
  const path = join(root, TARGET_CONFIG_FILE);
  if (!existsSync(path)) {
    throw new Error(`--target ${root} has no ${TARGET_CONFIG_FILE}: write the crew's scope for that repository there (see "Running it" in the README)`);
  }
  let raw;
  try {
    raw = JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    throw new Error(`${path} is not valid JSON: ${error.message}`);
  }
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) throw new Error(`${path} must hold a JSON object`);
  try {
    return normaliseConfig(raw);
  } catch (error) {
    throw new Error(`${path}: ${error.message}`);
  }
}

/**
 * Checks `target` (a path) and returns what the crew needs to work on it: `{ root, config, githubRepository,
 * projectKey }`. `root` is the absolute path of the checkout, whose `origin` remote, approvals file and `runs/<id>`
 * folder the crew uses. `config` is the checkout's own night-shift.config.json, validated. GITHUB_REPOSITORY and
 * SONAR_PROJECT_KEY must both be set in `env`. Throws an Error whose message says what is wrong.
 */
export function prepareTarget({ target, env = process.env }) {
  if (typeof target !== "string" || !target.trim()) throw new Error("--target needs the path of a git checkout");
  const root = resolve(target);
  if (!isFolder(root)) throw new Error(`--target ${root} is not a folder that exists`);
  if (!existsSync(join(root, ".git"))) throw new Error(`--target ${root} is not a git checkout (it has no .git)`);
  const config = readTargetConfig(root);
  const missing = REQUIRED_ENV.filter((name) => !String(env[name] ?? "").trim());
  if (missing.length > 0) {
    throw new Error(`With --target, set ${missing.join(" and ")} explicitly: the crew never falls back to this repository's GitHub repository or SonarQube project.`);
  }
  const githubRepository = env.GITHUB_REPOSITORY.trim();
  try {
    parseRepository(githubRepository);
  } catch (error) {
    throw new Error(`GITHUB_REPOSITORY is not usable: ${error.message}.`);
  }
  return { root, config, githubRepository, projectKey: env.SONAR_PROJECT_KEY.trim() };
}
