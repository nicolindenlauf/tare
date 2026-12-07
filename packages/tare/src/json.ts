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

/**
 * What of `value` (stored or imported) fits where `fallback` stands: the same kind of JSON, an
 * object, a list or a single value, with null fitting anywhere. Of two objects, each field the
 * fallback has is checked the same way; fields it doesn't have stay, as a map's keys do. undefined
 * where it doesn't fit at all.
 */
export const fitting = (value: unknown, fallback: unknown): unknown => {
  if (value === null || fallback === null || fallback === undefined) return value;
  if (kindOf(value) !== kindOf(fallback)) return undefined;
  if (!isRecord(value) || !isRecord(fallback)) return value;
  const fields: Record<string, unknown> = {};
  for (const [key, field] of Object.entries(value)) {
    const fit = fitting(field, fallback[key]);
    if (fit !== undefined) fields[key] = fit;
  }
  return fields;
};

/**
 * What of `value` deviates from `fallback`: nothing (undefined) where they are equal; of two
 * objects, only the fields that differ, each as its own deviation; anything else (lists included)
 * as it is.
 */
export const deviationOf = (value: unknown, fallback: unknown): Json | undefined => {
  if (equal(value, fallback)) return undefined;
  if (isRecord(value) && isRecord(fallback)) {
    const fields: Record<string, Json> = {};
    for (const [key, field] of Object.entries(value)) {
      const deviation = deviationOf(field, fallback[key]);
      if (deviation !== undefined) fields[key] = deviation;
    }
    return Object.keys(fields).length > 0 ? fields : undefined;
  }
  return value as Json;
};

/** A value from its deviation from `fallback` (see deviationOf). */
export const withDeviation = (fallback: unknown, deviation: unknown): unknown => {
  if (deviation === undefined) return fallback;
  if (isRecord(deviation) && isRecord(fallback)) {
    const merged: Record<string, unknown> = { ...fallback };
    for (const [key, field] of Object.entries(deviation))
      merged[key] = withDeviation(fallback[key], field);
    return merged;
  }
  return deviation;
};
