/** Canonical form used for storage and matching: uppercase, no spaces or dashes. */
export function normalizePlate(input: string): string {
  return input.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

/** "PB08AB1234" -> "PB08 AB 1234" (state + district, series, number). */
export function formatPlate(plate: string): string {
  const p = normalizePlate(plate);
  const m = p.match(/^([A-Z]{2})(\d{1,2})([A-Z]{0,3})(\d{1,4})$/);
  if (m) return [m[1] + m[2], m[3], m[4]].filter(Boolean).join(" ");
  // Other formats (e.g. BH series): split at letter/digit boundaries.
  return p.replace(/(\d)(?=[A-Z])|([A-Z])(?=\d)/g, "$1$2 ");
}

export function isPlausiblePlate(input: string): boolean {
  const p = normalizePlate(input);
  return p.length >= 6 && p.length <= 11 && /[A-Z]/.test(p) && /\d/.test(p);
}
