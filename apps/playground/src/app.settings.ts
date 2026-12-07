import { setting } from "@nico.lindenlauf/tare";

export const THEME = setting<"light" | "dark">("theme", { default: "light" });
