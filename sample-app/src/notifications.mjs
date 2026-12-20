// Builds the order confirmation email, or null when no email should be sent.
export function orderEmail(order, isEnabled) {
  if (typeof isEnabled !== "function") {
    throw new TypeError("isEnabled must be a flag reader function");
  }
  assertOrder(order);

  if (isEnabled("guildgate_kill_switch")) {
    return null;
  }

  const total = formatPounds(order.total);
  let subject = `Order confirmation #${order.id}`;
  if (isEnabled("new_email_templates")) {
    subject = `Your order ${order.id} is confirmed (${total})`;
  }

  const greetingName = hasCustomerName(order) ? order.customerName.trim() : "there";

  return {
    to: order.customerEmail,
    subject,
    body: [
      `Hi ${greetingName},`,
      "",
      `Thanks for shopping with us. We have received order ${order.id}.`,
      `Order total: ${total}`
    ].join("\n")
  };
}

function hasCustomerName(order) {
  if (typeof order.customerName === "string" && order.customerName.trim() !== "") {
    return true;
  } else {
    return false;
  }
}

function formatPounds(amount) {
  return `£${amount.toFixed(2)}`;
}

function assertOrder(order) {
  if (order === null || typeof order !== "object") {
    throw new TypeError("order must be an object");
  }
  if (typeof order.id !== "string" || order.id.trim() === "") {
    throw new TypeError("order needs an id");
  }
  if (typeof order.customerEmail !== "string" || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(order.customerEmail)) {
    throw new TypeError("order needs a valid customerEmail");
  }
  if (!Number.isFinite(order.total) || order.total < 0) {
    throw new RangeError("order total must be a non-negative number");
  }
}
