/** Values as they are stored: JSON. */
export type Json =
  | null
  | boolean
  | number
  | string
  | readonly Json[]
  | { readonly [key: string]: Json };

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Deep equality of JSON values. */
export const equal = (a: unknown, b: unknown): boolean => {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b))
    return a.length === b.length && a.every((item, index) => equal(item, b[index]));
  if (isRecord(a) && isRecord(b)) {
    const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
    return [...keys].every((key) => equal(a[key], b[key]));
  }
  return false;
};

const kindOf = (value: unknown) =>
  isRecord(value) ? "object" : Array.isArray(value) ? "list" : "single";

/** Whether `value` (stored or imported) is the same kind of JSON as `fallback`: an object, a list or
 * a single value. null is any. */
export const sameKind = (value: unknown, fallback: unknown): boolean =>
  value === null ||
  fallback === null ||
  fallback === undefined ||
  kindOf(value) === kindOf(fallback);
