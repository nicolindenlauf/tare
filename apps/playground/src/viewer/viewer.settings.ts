import { setting } from "@nico.lindenlauf/tare";

export const ZOOM = setting("weapons/viewer/zoom", {
  default: 1,
  mode: "throttle",
  throttleWait: 250,
});
