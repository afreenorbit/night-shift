function byAmount(a, b) {
  return a - b;
}

function withPosition(value, position) {
  return `${position}:${value}`;
}

function plain(value) {
  return String(value);
}

export function sortViaTernary(amounts, isEnabled) {
  return [...amounts].sort(isEnabled("probe") ? byAmount : undefined);
}

export function sortBare(amounts) {
  return [...amounts].sort();
}

export function mapViaTernary(list, isEnabled) {
  return list.map(isEnabled("probe") ? withPosition : plain);
}

export function mapTwoParams(list) {
  return list.map(withPosition);
}
