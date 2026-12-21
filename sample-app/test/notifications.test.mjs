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

test("accepts only addresses with one @ and a dot inside the domain", () => {
  const accepts = (customerEmail) => orderEmail({ ...order, customerEmail }, isEnabled) !== null;
  const valid = [
    "a@b.c", "first.last@mail.example.co.uk", "a@.b.c", "a@b..", "a+tag@b.c", `${"a".repeat(100_000)}@${".".repeat(100_000)}`
  ];
  for (const value of valid) {
    assert.equal(accepts(value), true, value.slice(0, 20));
  }
  const invalid = [
    "", "@b.c", "a@", "a@b", "a@b.", "a@.b", "a@@b.c", "a@b@c.d", "a b@c.d", "a@b.c ", "a@b.c\n", "\ta@b.c",
    `a@${"a".repeat(100_000)}@`, `${"a".repeat(100_000)}@${"a".repeat(100_000)}`
  ];
  for (const value of invalid) {
    assert.throws(() => orderEmail({ ...order, customerEmail: value }, isEnabled), TypeError, JSON.stringify(value.slice(0, 20)));
  }
});

test("legacy behaviour (flag winter_banner_2025): the email ends with a seasonal line", () => {
  const legacy = createFlagReader({ ...loadProductionFlagStates(), winter_banner_2025: true });
  assert.match(orderEmail(order, legacy).body, /Order total: £35\.99\n\nWarm wishes for the winter season from all of us!$/);
});

test("kill switch (flag guildgate_kill_switch) suppresses the email", () => {
  const killed = createFlagReader({ ...loadProductionFlagStates(), guildgate_kill_switch: true });
  assert.equal(orderEmail(order, killed), null);
});
