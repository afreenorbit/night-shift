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
  const subject = `Your order ${order.id} is confirmed (${total})`;

  const greetingName = hasCustomerName(order) ? order.customerName.trim() : "there";

  const lines = [
    `Hi ${greetingName},`,
    "",
    `Thanks for shopping with us. We have received order ${order.id}.`,
    `Order total: ${total}`
  ];
  if (isEnabled("winter_banner_2025")) {
    lines.push("", "Warm wishes for the winter season from all of us!");
  }

  return {
    to: order.customerEmail,
    subject,
    body: lines.join("\n")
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
  if (typeof order.customerEmail !== "string" || !isEmailAddress(order.customerEmail)) {
    throw new TypeError("order needs a valid customerEmail");
  }
  if (!Number.isFinite(order.total) || order.total < 0) {
    throw new RangeError("order total must be a non-negative number");
  }
}

// One "@", no whitespace, a non-empty local part and a dot inside the domain (neither its first nor last character).
function isEmailAddress(value) {
  if (/\s/.test(value)) {
    return false;
  }
  const parts = value.split("@");
  if (parts.length !== 2 || parts[0] === "") {
    return false;
  }
  const domain = parts[1];
  const dot = domain.indexOf(".", 1);
  return dot !== -1 && dot < domain.length - 1;
}
