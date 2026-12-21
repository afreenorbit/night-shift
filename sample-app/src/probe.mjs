function doubled(value) {
  return value * 2;
}

function tripled(value) {
  return value * 3;
}

export function viaTernary(list, isEnabled) {
  return list.map(isEnabled("probe") ? doubled : tripled);
}

export function direct(list) {
  return list.map(tripled);
}
