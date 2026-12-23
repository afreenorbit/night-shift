import assert from "node:assert/strict";
import { test } from "node:test";
import { groupIssuesByFile, janitorJobName, MAX_JANITOR_ATTEMPTS, planJanitorJobs, shiftTag } from "../src/janitor-plan.mjs";
import { mainIssues } from "./helpers/fake-crew.mjs";

const [pricingReturn, pricingTodo, checkoutImport] = mainIssues;

test("job names are sonar-<file stem> and safe as branch names", () => {
  assert.equal(janitorJobName("sample-app/src/pricing.mjs"), "sonar-pricing");
  assert.equal(janitorJobName("sample-app/src/flag-states.mjs"), "sonar-flag-states");
  assert.equal(janitorJobName("sample-app/src/odd name!.test.mjs"), "sonar-odd-name");
  assert.equal(janitorJobName("sample-app/src/.mjs"), "sonar-file");
});

test("job names drop leading and trailing dashes only, in linear time", () => {
  assert.equal(janitorJobName("sample-app/src/--a--b--.mjs"), "sonar-a--b");
  assert.equal(janitorJobName("sample-app/src/-!-x y-!-.mjs"), "sonar-x-y");
  assert.equal(janitorJobName("sample-app/src/---.mjs"), "sonar-file");
  assert.equal(janitorJobName("sample-app/src/!!!.mjs"), "sonar-file");
  const dashes = "-".repeat(100_000);
  assert.equal(janitorJobName(`sample-app/src/a${dashes}b${dashes}.mjs`), `sonar-a${dashes}b`);
});

test("groups issues by file, files in order and issues by line", () => {
  assert.deepEqual(groupIssuesByFile([pricingReturn, checkoutImport, pricingTodo, { rule: "x" }]), [
    { file: "sample-app/src/checkout.mjs", issues: [checkoutImport] },
    { file: "sample-app/src/pricing.mjs", issues: [pricingTodo, pricingReturn] }
  ]);
  assert.deepEqual(groupIssuesByFile(undefined), []);
});

test("plans one job per file with open issues", () => {
  const { queue, skipped } = planJanitorJobs(mainIssues, {});
  assert.deepEqual(queue, [
    { name: "sonar-checkout", file: "sample-app/src/checkout.mjs", issues: [checkoutImport], attempt: 1 },
    { name: "sonar-pricing", file: "sample-app/src/pricing.mjs", issues: [pricingTodo, pricingReturn], attempt: 1 }
  ]);
  assert.deepEqual(skipped, []);
});

test("skips files handled this shift and a file whose job failed twice; retries a job that failed once", () => {
  const job = (file, state, attempts = 1) => ({ file, state, attempts });
  const searchIssue = { ...pricingTodo, key: "AX-4", file: "sample-app/src/search.mjs" };
  const shippingIssue = { ...pricingTodo, key: "AX-5", file: "sample-app/src/shipping.mjs" };
  const cartIssue = { ...pricingTodo, key: "AX-6", file: "sample-app/src/cart.mjs" };
  const { queue, skipped } = planJanitorJobs([...mainIssues, searchIssue, shippingIssue, cartIssue], {
    "sonar-pricing": job("sample-app/src/pricing.mjs", "merged"),
    "sonar-checkout": job("sample-app/src/checkout.mjs", "blocked"),
    "sonar-search": job("sample-app/src/search.mjs", "failed", MAX_JANITOR_ATTEMPTS),
    "sonar-shipping": job("sample-app/src/shipping.mjs", "failed", 1),
    "sonar-cart": job("sample-app/src/cart.mjs", "running")
  });
  assert.deepEqual(queue, [{ name: "sonar-shipping", file: "sample-app/src/shipping.mjs", issues: [shippingIssue], attempt: 2 }]);
  assert.deepEqual(skipped.map(({ name, reason }) => [name, reason]), [
    ["sonar-cart", "already running"],
    ["sonar-checkout", "blocked earlier in this shift; it needs a human"],
    ["sonar-pricing", "already fixed in this shift"],
    ["sonar-search", "failed 2 times in this shift"]
  ]);
});

test("two files with the same stem get different job names", () => {
  const a = { ...pricingTodo, file: "sample-app/src/a/pricing.mjs" };
  const b = { ...pricingTodo, file: "sample-app/src/b/pricing.mjs" };
  assert.deepEqual(planJanitorJobs([a, b], {}).queue.map(({ name, file }) => [name, file]), [
    ["sonar-pricing", "sample-app/src/a/pricing.mjs"], ["sonar-pricing-2", "sample-app/src/b/pricing.mjs"]
  ]);
  const later = planJanitorJobs([b], { "sonar-pricing": { file: "sample-app/src/a/pricing.mjs", state: "merged" } });
  assert.deepEqual(later.queue.map(({ name }) => name), ["sonar-pricing-2"]);
});

test("a tag ends the name of a new job", () => {
  const { queue } = planJanitorJobs(mainIssues, {}, "1223-0248");
  assert.deepEqual(queue.map(({ name, file }) => [name, file]), [
    ["sonar-checkout-1223-0248", "sample-app/src/checkout.mjs"],
    ["sonar-pricing-1223-0248", "sample-app/src/pricing.mjs"]
  ]);
});

test("with a tag, two files with the same stem get different job names", () => {
  const a = { ...pricingTodo, file: "sample-app/src/a/pricing.mjs" };
  const b = { ...pricingTodo, file: "sample-app/src/b/pricing.mjs" };
  assert.deepEqual(planJanitorJobs([a, b], {}, "1223-0248").queue.map(({ name, file }) => [name, file]), [
    ["sonar-pricing-1223-0248", "sample-app/src/a/pricing.mjs"], ["sonar-pricing-1223-0248-2", "sample-app/src/b/pricing.mjs"]
  ]);
});

test("a file that already has a job keeps its name, whatever the tag is", () => {
  const job = { file: "sample-app/src/pricing.mjs", state: "failed", attempts: 1 };
  const { queue } = planJanitorJobs([pricingTodo], { "sonar-pricing": job }, "1223-0248");
  assert.deepEqual(queue, [{ name: "sonar-pricing", file: "sample-app/src/pricing.mjs", issues: [pricingTodo], attempt: 2 }]);
  const tagged = planJanitorJobs([pricingTodo], { "sonar-pricing-0101-0000": job }, "1223-0248");
  assert.deepEqual(tagged.queue.map(({ name }) => name), ["sonar-pricing-0101-0000"]);
});

test("without a tag, new job names stay as they were", () => {
  assert.deepEqual(planJanitorJobs(mainIssues).queue.map(({ name }) => name), ["sonar-checkout", "sonar-pricing"]);
  assert.deepEqual(planJanitorJobs(mainIssues, {}, "").queue.map(({ name }) => name), ["sonar-checkout", "sonar-pricing"]);
});

test("shiftTag is MMDD-HHmm in UTC, and empty for a missing or invalid time", () => {
  assert.equal(shiftTag("2026-12-23T02:48:05.210Z"), "1223-0248");
  assert.equal(shiftTag("2026-01-10T21:00:00.000Z"), "0110-2100");
  assert.equal(shiftTag("2026-03-05T23:09:00+02:00"), "0305-2109");
  assert.equal(shiftTag(undefined), "");
  assert.equal(shiftTag(null), "");
  assert.equal(shiftTag(""), "");
  assert.equal(shiftTag("not a time"), "");
});
