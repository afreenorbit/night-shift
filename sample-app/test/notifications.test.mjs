import assert from "node:assert/strict";
import { test } from "node:test";
import { loadProductionFlagStates } from "../src/flag-states.mjs";
import { createFlagReader } from "../src/flags.mjs";
import { orderEmail } from "../src/notifications.mjs";

const isEnabled = createFlagReader(loadProductionFlagStates());

const order = { id: "A100", customerEmail: "ada@example.com", customerName: "Ada", total: 35.99 };

test("builds the order confirmation email", () => {
  assert.deepEqual(orderEmail(order, isEnabled), {
    to: "ada@example.com",
    subject: "Your order A100 is confirmed (£35.99)",
    body: "Hi Ada,\n\nThanks for shopping with us. We have received order A100.\nOrder total: £35.99"
  });
});

test("greets customers without a name generically", () => {
  const email = orderEmail({ ...order, customerName: undefined }, isEnabled);
  assert.match(email.body, /^Hi there,/);
});

test("rejects malformed orders", () => {
  assert.throws(() => orderEmail(null, isEnabled), TypeError);
  assert.throws(() => orderEmail({ ...order, id: "" }, isEnabled), TypeError);
  assert.throws(() => orderEmail({ ...order, customerEmail: "not-an-email" }, isEnabled), TypeError);
  assert.throws(() => orderEmail({ ...order, total: -1 }, isEnabled), RangeError);
  assert.throws(() => orderEmail(order, undefined), TypeError);
});

test("kill switch (flag guildgate_kill_switch) suppresses the email", () => {
  const killed = createFlagReader({ ...loadProductionFlagStates(), guildgate_kill_switch: true });
  assert.equal(orderEmail(order, killed), null);
});

test("legacy behaviour (flag new_email_templates): old subject line", () => {
  const legacy = createFlagReader({ ...loadProductionFlagStates(), new_email_templates: false });
  assert.equal(orderEmail(order, legacy).subject, "Order confirmation #A100");
});
