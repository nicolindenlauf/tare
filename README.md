# tare

Settings kept as their deviation from a default, in memory and localStorage. Declare a key and its
default; tare keeps only what differs, reads and exports by key or scope, undoes by scope, follows
other tabs, and takes writes in a mode: manual, debounced, or driven (throttled).

Taring a scale zeroes it, so it shows only what you put on it: the default is the tare weight.

```sh
pnpm add @nico.lindenlauf/tare
```

React is optional (18 or 19), for `@nico.lindenlauf/tare/react`.

## Why

Apps usually keep user settings as one object in localStorage, every value written whole. Two
things go wrong with that over time:

- **Defaults can't move.** A stored value stays stored, even one the user never touched. Ship a
  better default and only new users get it.
- **Settings have no structure.** "Undo the last change in this panel", "export the market's
  settings", "reset the viewer" each need code of their own.

tare stores only what a user changed, per key. Change a default and everyone who never touched it
gets the new one. Keys are paths (`weapons/market/sort`), so everything works on one key or a whole
scope: read, reset, export, import, undo, subscribe.

Storage helpers like zustand's `persist` or jotai's `atomWithStorage` keep the state you hand them,
as it is. tare is only for settings: declared up front, kept as deviations, worked on by scope. For
app state that isn't a setting, use those.

tare runs in the browser only, for now (see [Roadmap](#roadmap)).

### Words

| Word               | Means                                                                                                                                                                                    |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| key, setting       | One value with a default, declared once: `"theme"`, `"weapons/market/sort"`.                                                                                                             |
| scope, path        | The keys under a path: `"weapons"` holds `"weapons/market/sort"`, `""` holds everything.                                                                                                 |
| kept, deviation    | What differs from the default: the only thing stored, exported and synced.                                                                                                               |
| mode               | How writes commit: at once (manual), once they rest (debounce), or at a steady rate (throttle).                                                                                          |
| commit             | A written value reaching memory, listeners and storage, together.                                                                                                                        |
| `write` vs `drive` | `write` is for the user or the app (manual, debounce), `drive` for an outside source like a simulation (throttle). A mode takes one; the other changes nothing and warns in development. |

## Declare

Next to the feature, in a `*.settings.ts` file. A key is global (`"theme"`) or a scope path
(`"weapons/market/sort"`); one key can't hold another.

```ts
// src/weapons/weapons.settings.ts
import { setting } from "@nico.lindenlauf/tare";

export const SORT = setting("weapons/market/sort", { default: { by: "name", desc: false } });
export const SEARCH = setting("weapons/market/search", { default: "", mode: "debounce" });
export const ZOOM = setting("weapons/viewer/zoom", { default: 1, mode: "throttle" });
```

```ts
// src/main.tsx
import { tare } from "@nico.lindenlauf/tare";
import { name } from "../package.json";

import.meta.glob("/src/**/*.settings.ts", { eager: true });
tare.start({ namespace: name }); // loads what is kept, follows other tabs
```

Vite resolves `import.meta.glob` as it builds: every `*.settings.ts` is imported into the entry, so
all declarations are in before `start`, those of routes loaded later included. A setting declared
after `start` still loads what is kept for it.

The namespace keeps apps on one origin apart (every Vite app on `localhost:5173` shares one
localStorage); the app's package name is a ready one.

## Use

```tsx
import { tare } from "@nico.lindenlauf/tare";
import { useRead, useReadMode } from "@nico.lindenlauf/tare/react";

const sort = useRead(SORT); // renders again when it changes
const driven = useReadMode(ZOOM) === "throttle";
tare.write(SORT, (sort) => ({ ...sort, desc: !sort.desc }));
tare.drive(ZOOM, simulation.zoom); // as often as it likes
```

Every function takes a setting, a key or a scope path; `""` is everything. A path nothing is declared
at throws.

| Function                                         | Does                                                                                                                                             |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `read(path)`                                     | The value, its default where nothing deviates. For a scope `{ key: value }`, the same object while nothing in it changes.                        |
| `readMode(path)`                                 | The mode, or `{ key: mode }`.                                                                                                                    |
| `write(key, value \| updater)`                   | For manual and debounce. An updater gets the value written last, even one still waiting. In another mode it changes nothing and returns `false`. |
| `drive(key, value \| updater)`                   | For throttle, the same way.                                                                                                                      |
| `writeMode(path, mode)`                          | Switches the mode, kept like a value.                                                                                                            |
| `reset(path, "value" \| "mode" \| "both")`       | Back to the declaration. Default `"both"`.                                                                                                       |
| `export(path)`                                   | `{ path, settings }`: only what is kept, never defaults.                                                                                         |
| `import(data \| json, { replace? })`             | Replaces its path (keys it doesn't hold go back to their defaults) unless `replace: false`. Returns `{ applied, dropped }`.                      |
| `batch(fn)`                                      | Everything inside is one undo step; what waits in a mode is committed as it ends.                                                                |
| `undo(path)`, `redo(path)`, `canUndo`, `canRedo` | The last change inside the path. Of a bulk change (batch, import, scope reset) only its part there; the rest can still be undone elsewhere.      |
| `subscribe(path, listener)`                      | Hears every value or mode change inside the path (see below). Returns the unsubscribe.                                                           |
| `subscribeUndo(path, listener)`                  | Hears when what `undo` or `redo` would do inside the path changes, even where no value did. Returns the unsubscribe.                             |
| `stop()`                                         | Commits what waits and lets go of storage, other tabs and the page; `start` may follow.                                                          |
| `useRead(path)`, `useReadMode(path)`             | From `tare/react`: `read` and `readMode` that render again on change. `createHooks(registry)` makes them for a registry of `createTare()`.       |
| `useCanUndo(path)`, `useCanRedo(path)`           | The same for `canUndo` and `canRedo`.                                                                                                            |

## Changes

`subscribe` hears what changed, how it was, and why, so anything can follow along:

```ts
tare.subscribe("weapons", (change) => {
  change.key; // "weapons/market/sort"
  change.value; // now (typed, for a setting)
  change.mode;
  change.previous; // { value, mode } before
  change.kept; // what deviates now, as storage and export hold it; {} at its defaults
  change.cause; // "write" | "drive" | "mode" | "reset" | "import" | "undo" | "redo"
  //               | "sync" (another tab) | "load" (from storage) | "declare" (a hot reload)
});
```

It fires once per committed change, and only when the value or the mode actually changed: a
debounced write is heard once it rests, a driven one at the throttled rate. A listener that throws
keeps neither the others nor the change from happening; its error is reported apart
(`reportError`).

## Modes

| Mode     | Written with | Commits                                                                        | Undo             |
| -------- | ------------ | ------------------------------------------------------------------------------ | ---------------- |
| manual   | `write`      | at once                                                                        | a step per write |
| debounce | `write`      | once the value rests for `debounceWait` (300 ms)                               | a step per burst |
| throttle | `drive`      | the first value at once, then the latest at most every `throttleWait` (500 ms) | none             |

A commit reaches memory, listeners and storage together; `read` gives the last one, so a debounced
text field keeps its own text meanwhile. What waits is committed before an undo, reset, import or
mode switch, as a batch ends, and when the page is hidden. Modes live in `src/modes.ts`; another one
is one more entry there.

## Kept

Each key is stored as `tare:<namespace>:<key>` → `{ value?, mode? }`, only what deviates from the
declaration: of an object only the fields that differ (deeply), lists whole. Equal to the
declaration, the key is removed. One limit follows: a field the default has, removed from the value,
comes back from the default.

What storage or an import holds is checked against the default's shape: an object, a list or a
single value has to stay one (null fits anywhere), field by field for objects. What doesn't fit is
dropped, with a warning in development. Fields the default doesn't have stay, so a `{}` default
works as a map. A single value isn't checked further, so a key whose type changes (a boolean
becoming a string) needs a new name until migrations come, and a type mixing kinds
(`string[] | "all"`) should default to `null`.

Declaring a key again (a hot reload) takes the new default and options and keeps what is kept.

```ts
tare.start({
  namespace: "my-app", // needed with storage; no ":"
  undo: 50, // changes kept per key; a setting may set its own
  replace: true, // what import does by default
  prune: false, // at start, delete what the namespace keeps for keys nothing declares
  debounceWait: 300, // a setting may set its own
  throttleWait: 500,
  storage: null, // memory only, no namespace needed; leave it out for localStorage
});
```

`prune` is off by default: a tab still running an older version of the app would delete what a newer
one keeps, and tab sync would then reset it in the newer tab too.

Any object shaped like localStorage works as `storage`; with a `subscribe(listener)` it follows
writes from elsewhere, as the default does through the `storage` event. Those arrive without undo
steps. `createTare()` makes a separate registry, e.g. for tests.

## Development

```sh
pnpm install
pnpm test        # Node, and the hooks in headless Chromium (Playwright 1.65.1)
pnpm lint        # oxlint, oxfmt, typecheck
pnpm build       # packages/tare/dist
pnpm dev         # the playground
```

Publish from `packages/tare` with `pnpm publish`. `publishConfig` switches the exports to `dist`,
which only pnpm applies, so other clients are stopped before they publish. `prepack` builds and
copies this README and the LICENSE in.

## Roadmap

- **Validation and migration per setting.** A `validate` (any Standard Schema: zod, valibot, …) to
  check what storage and imports hold beyond its shape, and a `version` with `migrate` to carry what
  is kept across a change of type, dropping fields the default no longer has.
- **Server rendering.** On a server tare gives the defaults, while the client's first render already
  reads what is kept, so hydration doesn't match. The fix: a server snapshot of the defaults, and
  what is kept after hydration.
