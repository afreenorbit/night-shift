import { lstat, mkdir, realpath } from "node:fs/promises";
import { basename, dirname, resolve } from "node:path";

const runPath = /^runs[/\\][a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/;

async function rejectNonDirectory(path) {
  let info;
  try {
    info = await lstat(path);
  } catch (error) {
    if (error.code === "ENOENT") return;
    throw error;
  }
  if (!info.isDirectory() || info.isSymbolicLink()) {
    throw new Error("Run paths must be regular directories");
  }
}

export async function resolveRunDirectory(value, root) {
  if (typeof value !== "string" || !runPath.test(value)) {
    throw new Error("Use runs/<shift-id> with letters, digits, hyphens or underscores");
  }
  await rejectNonDirectory(root);
  await mkdir(root, { recursive: true });
  const base = await realpath(root);
  const directory = resolve(base, basename(value.slice("runs/".length)));
  if (dirname(directory) !== base) throw new Error("Run path must stay inside runs/");
  await rejectNonDirectory(directory);
  return directory;
}
