// `--target <path>`: the crew works on another repository's checkout. Everything it needs to know about that
// repository is checked here, before the crew does anything, so a wrong path or a missing setting stops it at once.
import { existsSync, lstatSync, readFileSync, realpathSync } from "node:fs";
import { basename, dirname, join, resolve, sep } from "node:path";
import { normaliseConfig } from "./crew-config.mjs";
import { parseRepository } from "./github-checks.mjs";

export const TARGET_CONFIG_FILE = "night-shift.config.json";

/** The settings a target must give explicitly: the crew never falls back to this repository's defaults for them. */
const REQUIRED_ENV = ["GITHUB_REPOSITORY", "SONAR_PROJECT_KEY"];

/** A folder name: letters, digits, `.`, `_` and `-`, starting with a letter or a digit. */
const folderName = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/;

function allowedParentAdvice(parent) {
  return `Allowed parent folder: ${parent}. Set NIGHT_SHIFT_TARGETS to the folder that holds your checkouts to change it.`;
}

function samePath(left, right) {
  return process.platform === "win32" ? left.toLowerCase() === right.toLowerCase() : left === right;
}

/** The real, absolute path of the one folder `--target` may live in. */
function realParentOf(targetsRoot) {
  if (typeof targetsRoot !== "string" || !targetsRoot.trim()) {
    throw new Error("prepareTarget needs targetsRoot: the one folder that holds the checkouts --target may name");
  }
  try {
    const real = realpathSync(resolve(targetsRoot));
    if (!lstatSync(real).isDirectory()) throw new Error("not a folder");
    return real;
  } catch {
    throw new Error(`The folder that holds the targets, ${resolve(targetsRoot)}, is not a folder that exists. Set NIGHT_SHIFT_TARGETS to the folder that holds your checkouts.`);
  }
}

/**
 * The path of the target folder, rebuilt from its checked name inside the real parent. `target` is a folder name or a
 * path that resolves to a direct child of `targetsRoot`; the raw argument is never used past this function.
 */
function resolveTargetFolder(target, targetsRoot) {
  const parent = realParentOf(targetsRoot);
  const given = target.trim();
  const isName = !given.includes("/") && !given.includes("\\") && !given.includes(sep);
  const requested = isName ? resolve(parent, given) : resolve(given);
  const name = isName ? given : basename(requested);
  const requestedParent = dirname(requested);
  if (!isName && !samePath(requestedParent, parent) && !samePath(requestedParent, resolve(targetsRoot))) {
    throw new Error(`--target ${requested} is not directly inside the allowed parent folder. ${allowedParentAdvice(parent)}`);
  }
  if (!folderName.test(name)) {
    throw new Error(`--target ${JSON.stringify(name)} is not a usable folder name: use letters, digits, ".", "_" and "-", starting with a letter or a digit. ${allowedParentAdvice(parent)}`);
  }
  const root = resolve(parent, basename(name));
  if (!samePath(dirname(root), parent)) {
    throw new Error(`--target ${root} must stay directly inside the allowed parent folder. ${allowedParentAdvice(parent)}`);
  }
  let info;
  try {
    info = lstatSync(root);
  } catch (error) {
    if (error.code === "ENOENT") throw new Error(`--target ${root} is not a folder that exists`);
    throw error;
  }
  if (info.isSymbolicLink()) throw new Error(`--target ${root} is a symbolic link; name the real folder`);
  if (!info.isDirectory()) throw new Error(`--target ${root} is not a folder that exists`);
  return root;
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
 * Checks `target` (a folder name, or a path to a direct child of `targetsRoot`) and returns what the crew needs to work on it: `{ root, config, githubRepository,
 * projectKey }`. `root` is the absolute path of the checkout, whose `origin` remote, approvals file and `runs/<id>`
 * folder the crew uses. `config` is the checkout's own night-shift.config.json, validated. GITHUB_REPOSITORY and
 * SONAR_PROJECT_KEY must both be set in `env`. `targetsRoot` is the one folder the target must sit directly inside.
 * Throws an Error whose message says what is wrong.
 */
export function prepareTarget({ target, env = process.env, targetsRoot }) {
  if (typeof target !== "string" || !target.trim()) throw new Error("--target needs the path of a git checkout");
  const root = resolveTargetFolder(target, targetsRoot);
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
