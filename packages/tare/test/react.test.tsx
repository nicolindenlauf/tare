import { expect, it } from "vitest";
import { render } from "vitest-browser-react";
import { createTare, setting, tare } from "../src/index.ts";
import { createHooks, useRead, useReadMode } from "../src/react.ts";

const name = setting("profile/name", { default: "anonymous" });
const color = setting("profile/color", { default: "blue", mode: "debounce" });
tare.start({ storage: null, debounceWait: 50 });

const Profile = () => {
  const profile = useRead("profile") as Record<string, string>;
  const modes = useReadMode("profile") as Record<string, string>;
  return (
    <p>
      {useRead(name)} ({useReadMode(name)}) likes {profile["profile/color"]} (
      {modes["profile/color"]})
    </p>
  );
};

it("renders again when a value or a mode changes", async () => {
  const screen = await render(<Profile />);
  await expect.element(screen.getByText("anonymous (manual) likes blue (debounce)")).toBeVisible();
  tare.write(name, "ada");
  await expect.element(screen.getByText("ada (manual) likes blue (debounce)")).toBeVisible();
  tare.write(color, "green");
  await expect.element(screen.getByText("ada (manual) likes green (debounce)")).toBeVisible();
  tare.writeMode("profile", "throttle");
  await expect.element(screen.getByText("ada (throttle) likes green (throttle)")).toBeVisible();
});

it("renders a registry of its own through its hooks", async () => {
  const own = createTare();
  const level = own.setting("level", { default: 1 });
  own.start({ storage: null });
  const hooks = createHooks(own);
  const Level = () => <p>level {hooks.useRead(level)}</p>;
  const screen = await render(<Level />);
  await expect.element(screen.getByText("level 1")).toBeVisible();
  own.write(level, (current) => current + 1);
  await expect.element(screen.getByText("level 2")).toBeVisible();
});
