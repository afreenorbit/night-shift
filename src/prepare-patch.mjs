import { execFile } from "node:child_process";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";

const execute = promisify(execFile);
const fixture = new URL("../fixtures/checkout/", import.meta.url);
const checkoutSource = "checkout.mjs";
const checkoutTest = "checkout.test.mjs";
const allowedSource = /^export\s+function\s+checkoutDestination\(\s*\)\s*\{\s*return\s+(["'])\/checkout\/review\1;?\s*\}\s*$/;

function eligibleFixture(candidate) {
  return candidate?.name === "old_checkout_flow" && candidate.enabled === true;
}

async function readPreparedSource(directory) {
  const path = join(directory, "checkout", checkoutSource);
  try {
    const source = await readFile(path, "utf8");
    return allowedSource.test(source.trim()) ? path : null;
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    return null;
  }
}

export async function preparePatch({ directory, candidate, tirionBin = "tirion", invokeTirion = execute }) {
  if (!eligibleFixture(candidate)) {
    return { status: "skipped", reason: "The snapshot has no eligible checkout fixture flag" };
  }

  try {
    if (await readPreparedSource(directory)) {
      return { status: "prepared", reason: "Reused the saved checkout patch" };
    }
    const target = join(directory, "checkout");
    await mkdir(target, { recursive: true });
    const original = await readFile(new URL(checkoutSource, fixture), "utf8");
    const test = await readFile(new URL(checkoutTest, fixture), "utf8");
    await writeFile(join(target, checkoutTest), test);
    const pendingSource = join(target, "checkout.pending");
    const prompt = [
      "Show a self-contained JavaScript example in the answer only. No file edits or tool calls are needed.",
      "If isFlagEnabled always returns true, what is the equivalent implementation of this function?",
      "Use the same exported name, take no arguments, and use a single return statement.",
      original
    ].join("\n");
    await invokeTirion(tirionBin, [
      "--cd", target, "--mode", "ask", "--access", "workspace",
      "--prompt-permission-mode", "fail-on-ask", "--reasoning-effort", "low",
      "--max-output-tokens", "450", "--timeout", "180", "-o", pendingSource, "--prompt", prompt
    ], { timeout: 190_000, windowsHide: true });
    const response = (await readFile(pendingSource, "utf8")).trim();
    const examples = response.match(new RegExp(allowedSource.source, "gm")) ?? [];
    if (examples.length !== 1) {
      return { status: "failed", reason: "Tirion returned code outside the expected checkout fixture scope" };
    }
    const source = examples[0].trim();
    await writeFile(pendingSource, `${source}\n`);
    await rename(pendingSource, join(target, checkoutSource));
    return { status: "prepared", reason: "Tirion prepared a checkout patch for review" };
  } catch {
    return { status: "failed", reason: "Tirion could not prepare a patch" };
  }
}

export async function verifyPatch({ directory, candidate }) {
  if (!eligibleFixture(candidate)) {
    return { status: "skipped", reason: "No checkout patch was requested" };
  }
  try {
    if (!await readPreparedSource(directory)) {
      return { status: "failed", reason: "The expected checkout patch is missing or outside scope" };
    }
    const target = join(directory, "checkout");
    await writeFile(join(target, checkoutTest), await readFile(new URL(checkoutTest, fixture)));
    await execute(process.execPath, ["--test", checkoutTest], { cwd: target, timeout: 15_000, windowsHide: true });
    return { status: "passed", reason: "The checkout behaviour test passed with the flag removed" };
  } catch {
    return { status: "failed", reason: "The checkout behaviour test failed" };
  }
}
