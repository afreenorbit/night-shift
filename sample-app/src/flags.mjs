// Read-only feature flag lookup over a { name: boolean } map.
export function createFlagReader(states) {
  const flags = new Map(Object.entries(states ?? {}));
  return function isEnabled(name) {
    if (!flags.has(name)) {
      throw new TypeError(`Unknown flag: ${String(name)}`);
    }
    return Boolean(flags.get(name));
  };
}
