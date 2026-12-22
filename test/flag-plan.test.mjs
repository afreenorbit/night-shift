import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { planFlags } from "../src/flag-plan.mjs";

const approvals = JSON.parse(await readFile(new URL("./fixtures/sample-app/flags/approvals.json", import.meta.url), "utf8"));
const state = (enabled) => ({ enabled, segmentOverrides: 0, identityOverrides: 0 });
const envelope = (flags) => ({ environments: ["staging", "production"], flags });
const flag = (name, approvedAfterMinutes, enabled = true) => ({
  name, type: "boolean", retirementApproved: true, approvedAfterMinutes,
  states: { staging: state(enabled), production: state(enabled) }
});

test("only flags whose approval has arrived are due, in approval order", () => {
  const start = planFlags(approvals, { minutesSinceStart: 0 });
  assert.deepEqual(start.due, [{ name: "old_checkout_flow", keep: true }]);
  assert.deepEqual(start.waiting.map(({ name }) => name), [
    "rounding_v2", "holiday_discount_2025", "fuzzy_search", "free_shipping_threshold", "new_email_templates"
  ]);

  const later = planFlags(approvals, { minutesSinceStart: 150 });
  assert.deepEqual(later.due, [
    { name: "old_checkout_flow", keep: true },
    { name: "rounding_v2", keep: true },
    { name: "holiday_discount_2025", keep: false },
    { name: "fuzzy_search", keep: true }
  ]);
  assert.deepEqual(later.waiting, [
    { name: "free_shipping_threshold", approvedAfterMinutes: 210 },
    { name: "new_email_templates", approvedAfterMinutes: 270 }
  ]);
});

test("overrides, missing approvals and control flags are skipped at any time", () => {
  const { skipped } = planFlags(approvals, { minutesSinceStart: 360 });
  assert.deepEqual(skipped, [
    { name: "ml_recommendations", reason: "inconsistent or invalid environment states" },
    { name: "legacy_tax_table", reason: "retirement has not been approved" },
    { name: "gift_wrap_option", reason: "retirement has not been approved" },
    { name: "checkout_v2", reason: "retirement has not been approved" },
    { name: "guildgate_kill_switch", reason: "excluded control flag" }
  ]);
});

test("due flags with the same approval time are sorted by name", () => {
  const plan = planFlags(envelope([flag("zeta", 5), flag("alpha", 5, false), flag("mid", 1)]), { minutesSinceStart: 5 });
  assert.deepEqual(plan.due, [{ name: "mid", keep: true }, { name: "alpha", keep: false }, { name: "zeta", keep: true }]);
});

test("rejects an invalid envelope, environment list or clock", () => {
  assert.throws(() => planFlags(null, { minutesSinceStart: 0 }), TypeError);
  for (const environments of [[], ["staging", "staging"], ["staging", null], [" "]]) {
    assert.throws(() => planFlags({ ...approvals, environments }, { minutesSinceStart: 0 }), TypeError);
  }
  assert.throws(() => planFlags(approvals, {}), TypeError);
});

test("requires valid states that agree, with no overrides, in every environment", () => {
  const base = flag("legacy_banner", 0);
  const approved = base.states.staging;
  for (const badProduction of [
    undefined,
    { ...approved, enabled: false },
    { ...approved, enabled: "true" },
    { ...approved, segmentOverrides: 1 },
    { ...approved, identityOverrides: 1 },
    { ...approved, identityOverrides: "0" }
  ]) {
    const states = badProduction === undefined ? { staging: approved } : { staging: approved, production: badProduction };
    const plan = planFlags(envelope([{ ...base, states }]), { minutesSinceStart: 10 });
    assert.deepEqual(plan.due, []);
    assert.deepEqual(plan.waiting, []);
    assert.equal(plan.skipped.length, 1);
    assert.equal(typeof plan.skipped[0].reason, "string");
  }
});

test("legacyTests, the approver's test titles, are passed on for a due flag, once each, and for no other", () => {
  const titles = ["charges the old fee", "charges the old fee", "sends the old notice"];
  const plan = planFlags(envelope([
    { ...flag("with_titles", 0), legacyTests: titles },
    flag("without_titles", 0),
    { ...flag("later", 30), legacyTests: ["not yet"] }
  ]), { minutesSinceStart: 10 });
  assert.deepEqual(plan.due, [
    { name: "with_titles", keep: true, legacyTests: ["charges the old fee", "sends the old notice"] },
    { name: "without_titles", keep: true }
  ]);
  assert.ok(!Object.hasOwn(plan.due[1], "legacyTests"), "a flag without titles keeps today's rule");
  assert.deepEqual(plan.waiting, [{ name: "later", approvedAfterMinutes: 30 }]);
  assert.deepEqual(plan.skipped, []);
});

test("a flag whose legacyTests are unusable is skipped, never guessed at", () => {
  const reason = "legacyTests must be a non-empty list of test titles";
  const bad = [[], "a title", { 0: "a title" }, [""], ["   "], [3], [null], ["fine", 7], null];
  const plan = planFlags(envelope(bad.map((legacyTests, index) => ({ ...flag(`flag${index}`, 0), legacyTests }))), { minutesSinceStart: 10 });
  assert.deepEqual(plan.due, []);
  assert.deepEqual(plan.waiting, []);
  assert.deepEqual(plan.skipped, bad.map((_, index) => ({ name: `flag${index}`, reason })));
});

test("rejects non-Boolean, duplicate, malformed and badly timed flags", () => {
  const plan = planFlags(envelope([
    { ...flag("multivariate", 0), type: "string" },
    flag("twice", 0),
    flag("twice", 0),
    flag("1bad", 0),
    null,
    { ...flag("unapproved", 0), retirementApproved: "yes" },
    flag("no_time", null),
    flag("negative_time", -1),
    flag("guildgate_brake", 0)
  ]), { minutesSinceStart: 60 });
  assert.deepEqual(plan.due, []);
  assert.deepEqual(plan.skipped.map(({ name }) => name), [
    "multivariate", "twice", "twice", "1bad", "(invalid name)", "unapproved", "no_time", "negative_time", "guildgate_brake"
  ]);
  assert.equal(plan.skipped.at(-1).reason, "excluded control flag");
});
