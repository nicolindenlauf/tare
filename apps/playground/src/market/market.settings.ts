import { setting } from "@nico.lindenlauf/tare";

export const SORT = setting<{ by: "name" | "price" | "damage"; desc: boolean }>(
  "weapons/market/sort",
  { default: { by: "name", desc: false } },
);
export const SEARCH = setting("weapons/market/search", { default: "", mode: "debounce" });
