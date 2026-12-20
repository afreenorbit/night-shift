/**
 * Orders strings by UTF-16 code units, exactly as `Array.prototype.sort()` without a comparator does,
 * so file lists keep git's byte order rather than a locale's.
 */
export function compareCodeUnits(a, b) {
  if (a < b) return -1;
  return a > b ? 1 : 0;
}
