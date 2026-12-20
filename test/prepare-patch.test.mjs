import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { preparePatch, verifyPatch } from "../src/prepare-patch.mjs";

test("saves only the checkout function returned by Tirion", async (context) => {
  const directory = await mkdtemp(join(tmpdir(), "night-shift-tirion-"));
  context.after(() => rm(directory, { force: true, recursive: true }));
  const candidate = { name: "old_checkout_flow", enabled: true };
  const functionSource = 'export function checkoutDestination() { return "/checkout/review"; }';
  const result = await preparePatch({
    directory,
    candidate,
    invokeTirion: async (file, args) => {
      assert.equal(file, "tirion");
      assert.match(args.at(-1), /old_checkout_flow/);
      const outputPath = args[args.indexOf("-o") + 1];
      await writeFile(outputPath, ["JavaScript example:", "", "```js", functionSource, "```", ""].join("\n"));
    }
  });
  assert.equal(result.status, "prepared");
  assert.equal(await readFile(join(directory, "checkout", "checkout.mjs"), "utf8"), `${functionSource}\n`);
  assert.equal((await verifyPatch({ directory, candidate })).status, "passed");
});

test("reuses a verified-shape patch on recovery and rejects unrelated code", async (context) => {
  const directory = await mkdtemp(join(tmpdir(), "night-shift-patch-"));
  context.after(() => rm(directory, { force: true, recursive: true }));
  const checkout = join(directory, "checkout");
  await mkdir(checkout);
  const source = join(checkout, "checkout.mjs");
  await writeFile(source, 'export function checkoutDestination() { return "/checkout/review"; }\n');
  const candidate = { name: "old_checkout_flow", enabled: true };
  const settings = { directory, candidate };
  const result = await preparePatch({ ...settings, tirionBin: "must-not-be-invoked" });
  assert.equal(result.status, "prepared");
  assert.match(result.reason, /Reused/);
  assert.equal((await verifyPatch(settings)).status, "passed");

  await writeFile(source, 'export function checkoutDestination() { return "/basket/legacy"; }\n');
  assert.equal((await verifyPatch(settings)).status, "failed");
});
