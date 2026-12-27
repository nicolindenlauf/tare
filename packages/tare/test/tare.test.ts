import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTare, type Change, type SyncStorage } from "../src/index.ts";

/** What the tests' app keeps in storage is under this. */
const PREFIX = "tare:app:";

/** localStorage in memory, plus another tab writing to it. */
const memory = (initial: Record<string, unknown> = {}) => {
  const map = new Map(
    Object.entries(initial).map(([key, value]) => [
      key,
      typeof value === "string" ? value : JSON.stringify(value),
    ]),
  );
  const listeners = new Set<(key: string | null) => void>();
  const storage: SyncStorage = {
    get length() {
      return map.size;
    },
    key: (index) => [...map.keys()][index] ?? null,
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => void map.set(key, value),
    removeItem: (key) => void map.delete(key),
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  const stored = (key: string) => {
    const raw = map.get(PREFIX + key);
    return raw === undefined ? undefined : JSON.parse(raw);
  };
  const otherTab = (key: string | null, kept?: unknown) => {
    if (key === null) map.clear();
    else if (kept === undefined) map.delete(PREFIX + key);
    else map.set(PREFIX + key, JSON.stringify(kept));
    for (const listener of listeners) listener(key === null ? null : PREFIX + key);
  };
  return { storage, map, stored, otherTab };
};

const setup = (initial?: Record<string, unknown>) => {
  const store = memory(initial);
  const tare = createTare();
  const theme = tare.setting("theme", { default: "dark" });
  const sort = tare.setting("weapons/market/sort", {
    default: { by: "name", desc: false, columns: ["name", "price"] },
  });
  const search = tare.setting("weapons/market/search", { default: "", mode: "debounce" });
  const zoom = tare.setting("weapons/viewer/zoom", { default: 1, mode: "throttle" });
  return { tare, theme, sort, search, zoom, ...store };
};

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("declaring", () => {
  it("refuses bad keys and keys that would hold one another", () => {
    const tare = createTare();
    tare.setting("a/b", { default: 1 });
    expect(() => tare.setting("a", { default: 1 })).toThrow(/hold/);
    expect(() => tare.setting("a/b/c", { default: 1 })).toThrow(/hold/);
    expect(() => tare.setting("a//c", { default: 1 })).toThrow(/key/);
    expect(() => tare.setting("/a", { default: 1 })).toThrow(/key/);
    expect(() => tare.setting("x", { default: 1, mode: "auto" as "manual" })).toThrow(/mode/);
    tare.setting("ab", { default: 1 }); // a sibling by name, not a scope
  });

  it("takes a declaration again (a hot reload): the new default, what is kept stays", () => {
    const { tare, sort } = setup();
    tare.start({ storage: null });
    tare.write(sort, { ...sort.default, desc: true });
    const next = tare.setting("weapons/market/sort", {
      default: { by: "price", desc: false, columns: [] },
    });
    expect(tare.read(next)).toEqual({ ...sort.default, desc: true });
    tare.reset(next);
    expect(tare.read(next)).toBe(next.default);
  });

  it("starts once, until it stops", () => {
    const { tare } = setup();
    tare.start({ storage: null });
    expect(() => tare.start({ storage: null })).toThrow(/started/);
    tare.stop();
    tare.start({ storage: null });
  });

  it("stops: commits what waits, then lets go of storage and other tabs", () => {
    const { tare, theme, search, storage, stored, otherTab } = setup();
    tare.start({ namespace: "app", storage });
    tare.write(search, "typed");
    tare.stop();
    expect(stored(search.key)).toEqual({ value: "typed" });
    otherTab("theme", { value: "light" });
    expect(tare.read(theme)).toBe("dark");
    tare.write(theme, "blue"); // in memory only
    expect(stored("theme")).toEqual({ value: "light" });
    tare.start({ namespace: "app", storage });
    expect(tare.read(theme)).toBe("light");
  });
});

describe("reading and writing", () => {
  it("reads defaults, written values, and scopes; undeclared paths throw", () => {
    const { tare, theme, sort } = setup();
    tare.start({ storage: null });
    expect(tare.read(theme)).toBe("dark");
    expect(tare.write(theme, "light")).toBe(true);
    expect(tare.read("theme")).toBe("light");
    expect(tare.read("weapons/market")).toEqual({
      "weapons/market/sort": sort.default,
      "weapons/market/search": "",
    });
    expect(Object.keys(tare.read("") as object)).toHaveLength(4);
    expect(() => tare.read("weapons/armor")).toThrow(/declared/);
    expect(() => tare.read("weapons/mark")).toThrow(/declared/);
    expect(() => tare.write("weapons/market", 1)).toThrow(/declared/);
  });

  it("gives a scope the same object while nothing in it changes", () => {
    const { tare, theme } = setup();
    tare.start({ storage: null });
    const first = tare.read("weapons");
    const all = tare.read("");
    tare.write(theme, "light");
    expect(tare.read("weapons")).toBe(first);
    expect(tare.read("")).not.toBe(all);
    tare.write("weapons/market/sort", (sort: object) => ({ ...sort, desc: true }));
    expect(tare.read("weapons")).not.toBe(first);
  });

  it("gives a scope what was declared since it was read: a key, another default", () => {
    const { tare } = setup();
    tare.start({ storage: null });
    tare.read("weapons/market");
    tare.setting("weapons/market/page", { default: 1 });
    expect(tare.read("weapons/market")).toMatchObject({ "weapons/market/page": 1 });
    tare.setting("weapons/market/page", { default: 2 });
    expect(tare.read("weapons/market")).toMatchObject({ "weapons/market/page": 2 });
  });

  it("keeps a value whole, and none equal to the default", () => {
    const { tare, sort, storage, stored, map } = setup();
    tare.start({ namespace: "app", storage });
    const desc = { by: "name", desc: true, columns: ["name", "price"] };
    tare.write(sort, desc);
    expect(stored(sort.key)).toEqual({ value: desc });
    tare.write(sort, { by: "name", desc: false, columns: ["name", "price"] });
    expect(map.size).toBe(0);
    expect(tare.read(sort)).toBe(sort.default);
  });

  it("gives back what was written, without the default's fields it hasn't, also once loaded", () => {
    type Filter = { field: string; inner?: { min?: number; max?: number } | string };
    const { storage } = memory();
    const open = () => {
      const tare = createTare();
      const filter = tare.setting<Filter | null>("filter", {
        default: { field: "total", inner: { min: 20 } },
      });
      tare.start({ namespace: "app", storage });
      return { tare, filter };
    };
    for (const value of [
      { field: "total" },
      { field: "total", inner: { max: 90 } },
      { field: "market" },
      { field: "rarity", inner: "rare" },
      null,
    ]) {
      const { tare, filter } = open();
      tare.write(filter, value);
      expect(tare.read(filter)).toEqual(value);
      tare.stop();
      const again = open();
      expect(again.tare.read(again.filter)).toEqual(value);
      again.tare.stop();
    }
  });

  it("builds an updater on the value written last, even one still waiting", () => {
    const { tare, zoom } = setup();
    const counter = tare.setting("counter", { default: 0 });
    const typed = tare.setting("typed", { default: 0, mode: "debounce" });
    tare.start({ storage: null });
    tare.write(counter, (count) => count + 1);
    tare.write(counter, (count) => count + 1);
    expect(tare.read(counter)).toBe(2);
    for (let tick = 0; tick < 5; tick++) tare.write(typed, (count) => count + 1);
    expect(tare.read(typed)).toBe(0);
    vi.runAllTimers();
    expect(tare.read(typed)).toBe(5);
    // A wheel driving the zoom faster than it is committed.
    for (let tick = 0; tick < 10; tick++) tare.drive(zoom, (level) => level * 2);
    vi.runAllTimers();
    expect(tare.read(zoom)).toBe(1024);
  });
});

describe("storage", () => {
  it("loads what is kept, cleans what doesn't fit, leaves what nothing declares", () => {
    const kept = { by: "price", desc: true, columns: ["price"] };
    const { tare, theme, sort, storage, stored, map } = setup({
      "tare:app:theme": { value: "light" },
      "tare:app:weapons/market/sort": { value: kept, mode: "debounce" },
      "tare:app:gone": { value: 1 },
      "tare:app:weapons/market/search": "not json",
      "tare:app:weapons/viewer/zoom": { value: 1, mode: "throttle" },
      other: "untouched",
    });
    tare.start({ namespace: "app", storage });
    expect(tare.read(theme)).toBe("light");
    expect(tare.read(sort)).toEqual(kept);
    expect(tare.readMode(sort)).toBe("debounce");
    expect(map.has("tare:app:weapons/market/search")).toBe(false);
    // Equal to its declaration: nothing to keep.
    expect(stored("weapons/viewer/zoom")).toBeUndefined();
    // Perhaps a newer version's, in another tab.
    expect(stored("gone")).toEqual({ value: 1 });
    expect(map.get("other")).toBe("untouched");
  });

  it("prunes what nothing declares, when asked, and warns of a key declared too late", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { tare, storage, map } = setup({
      "tare:app:gone": { value: 1 },
      "tare:app:late": { value: 5 },
      "tare:other:gone": { value: 1 },
    });
    tare.start({ namespace: "app", storage, prune: true });
    expect(map.has("tare:app:gone")).toBe(false);
    expect(map.has("tare:other:gone")).toBe(true); // another app's
    expect(warn).not.toHaveBeenCalled();
    const late = tare.setting("late", { default: 0 });
    expect(tare.read(late)).toBe(0);
    expect(warn).toHaveBeenCalledWith(expect.stringMatching(/"late" was declared after start/));
    warn.mockRestore();
  });

  it("loads a setting declared after start", () => {
    const { tare, storage } = setup({ "tare:app:late": { value: 5 } });
    tare.start({ namespace: "app", storage });
    const late = tare.setting("late", { default: 0 });
    expect(tare.read(late)).toBe(5);
  });

  it("keeps apps on one storage apart by namespace, and needs one", () => {
    const { storage, map } = memory({ "tare:market:theme": { value: "light" } });
    const market = createTare();
    const viewer = createTare();
    const marketTheme = market.setting("theme", { default: "dark" });
    const viewerTheme = viewer.setting("theme", { default: "dark" });
    market.start({ namespace: "market", storage, prune: true });
    viewer.start({ namespace: "viewer", storage, prune: true });
    expect(viewer.read(viewerTheme)).toBe("dark");
    viewer.write(viewerTheme, "blue");
    expect(market.read(marketTheme)).toBe("light");
    expect(map.get("tare:viewer:theme")).toBe(JSON.stringify({ value: "blue" }));
    expect(map.get("tare:market:theme")).toBe(JSON.stringify({ value: "light" }));
    for (const config of [{}, { namespace: "" }, { namespace: "a:b" }])
      expect(() => createTare().start(config as never)).toThrow(/namespace/);
  });

  it("drops what isn't the default's kind, warning once", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const store = memory({
      "tare:app:zoom": { value: 2 }, // a number, kept before the default became an object
      "tare:app:columns": { value: { name: true } }, // an object where a list is
      "tare:app:weights": { value: { axe: 2 } }, // a map
      "tare:app:selected": { value: "axe" }, // null is any kind
    });
    const tare = createTare();
    const zoom = tare.setting("zoom", { default: { level: 1, center: [0, 0] } });
    const columns = tare.setting("columns", { default: ["name"] });
    const weights = tare.setting<Record<string, number>>("weights", { default: {} });
    const selected = tare.setting<string | null>("selected", { default: null });
    tare.start({ namespace: "app", storage: store.storage });
    expect(tare.read(zoom)).toBe(zoom.default);
    expect(tare.read(columns)).toBe(columns.default);
    expect(tare.read(weights)).toEqual({ axe: 2 });
    expect(tare.read(selected)).toBe("axe");
    expect(store.stored("zoom")).toBeUndefined();
    expect(store.stored("columns")).toBeUndefined();
    expect(warn).toHaveBeenCalledTimes(2);
    // An import goes through the same check.
    tare.import({ path: "zoom", settings: { zoom: { value: "far" } } });
    expect(tare.read(zoom)).toBe(zoom.default);
    warn.mockRestore();
  });

  it("follows other tabs, without undo steps", () => {
    const { tare, theme, storage, otherTab } = setup();
    tare.start({ namespace: "app", storage });
    const heard: Change[] = [];
    tare.subscribe("", (change) => heard.push(change));
    otherTab("theme", { value: "light" });
    expect(tare.read(theme)).toBe("light");
    expect(heard).toMatchObject([{ key: "theme", value: "light", cause: "sync" }]);
    expect(tare.canUndo()).toBe(false);
    otherTab("weapons/market/search", { mode: "manual" });
    expect(tare.readMode("weapons/market/search")).toBe("manual");
    otherTab(null);
    expect(tare.read(theme)).toBe("dark");
    expect(tare.readMode("weapons/market/search")).toBe("debounce");
  });

  it("keeps values in memory when storage refuses", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { tare, theme, storage } = setup();
    tare.start({
      namespace: "app",
      storage: {
        ...storage,
        get length() {
          return 0;
        },
        setItem: () => {
          throw new Error("full");
        },
      },
    });
    tare.write(theme, "light");
    tare.write(theme, "blue");
    expect(tare.read(theme)).toBe("blue");
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });
});

describe("modes", () => {
  it("accepts only its write method, warning once of the other", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { tare, theme, zoom, search } = setup();
    tare.start({ storage: null });
    expect(tare.drive(theme, "light")).toBe(false);
    expect(tare.write(zoom, 2)).toBe(false);
    expect(tare.write(zoom, 3)).toBe(false);
    expect(tare.drive(search, "x")).toBe(false);
    expect(tare.read(theme)).toBe("dark");
    expect(tare.read(zoom)).toBe(1);
    expect(warn.mock.calls.map(([message]) => message)).toEqual([
      'tare: drive("theme") changed nothing: in manual mode it takes write',
      'tare: write("weapons/viewer/zoom") changed nothing: in throttle mode it takes drive',
      'tare: drive("weapons/market/search") changed nothing: in debounce mode it takes write',
    ]);
    warn.mockRestore();
  });

  it("debounce commits once the value rests, as one undo step", () => {
    const { tare, search, storage, stored } = setup();
    tare.start({ namespace: "app", storage, debounceWait: 100 });
    tare.write(search, "a");
    vi.advanceTimersByTime(60);
    tare.write(search, "ab");
    vi.advanceTimersByTime(60);
    expect(tare.read(search)).toBe("");
    expect(stored(search.key)).toBeUndefined();
    vi.advanceTimersByTime(40);
    expect(tare.read(search)).toBe("ab");
    expect(stored(search.key)).toEqual({ value: "ab" });
    expect(tare.undo()).toBe(true);
    expect(tare.read(search)).toBe("");
  });

  it("throttle commits the first value at once, then the latest once per wait, without undo", () => {
    const { tare, zoom, storage, stored } = setup();
    const own = tare.setting("own", { default: 0, mode: "throttle", throttleWait: 50 });
    tare.start({ namespace: "app", storage, throttleWait: 100 });
    const heard: unknown[] = [];
    tare.subscribe(zoom, ({ value }) => heard.push(value));
    for (let step = 2; step <= 9; step++) {
      tare.drive(zoom, step);
      vi.advanceTimersByTime(30);
    }
    // 2 at 0 ms, then the latest at 100 and 200 ms.
    expect(heard).toEqual([2, 5, 8]);
    vi.advanceTimersByTime(100);
    expect(heard).toEqual([2, 5, 8, 9]);
    expect(stored(zoom.key)).toEqual({ value: 9 });
    expect(tare.canUndo()).toBe(false);
    // Its own wait.
    tare.drive(own, 1);
    tare.drive(own, 2);
    vi.advanceTimersByTime(50);
    expect(tare.read(own)).toBe(2);
  });

  it("switches modes per key or scope, kept as a deviation, and undoable", () => {
    const { tare, zoom, search, storage, stored } = setup();
    tare.start({ namespace: "app", storage });
    tare.write(search, "pending");
    tare.writeMode("weapons", "manual");
    // What waited is committed before the switch.
    expect(tare.read(search)).toBe("pending");
    expect(tare.readMode("weapons")).toEqual({
      "weapons/market/sort": "manual",
      "weapons/market/search": "manual",
      "weapons/viewer/zoom": "manual",
    });
    expect(stored(zoom.key)).toEqual({ mode: "manual" });
    expect(stored("weapons/market/sort")).toBeUndefined();
    expect(tare.write(zoom, 3)).toBe(true);
    expect(tare.read(zoom)).toBe(3);
    tare.undo(); // the write
    tare.undo(); // the switch
    expect(tare.readMode(zoom)).toBe("throttle");
    expect(tare.readMode(search)).toBe("debounce");
    expect(() => tare.writeMode(zoom, "auto" as "manual")).toThrow(/mode/);
  });

  it("commits what waits when the page goes", () => {
    const listeners = new Map<string, () => void>();
    const target = {
      addEventListener: (type: string, fn: () => void) => listeners.set(type, fn),
      removeEventListener: (type: string) => listeners.delete(type),
    };
    vi.stubGlobal("window", target);
    vi.stubGlobal("document", { ...target, visibilityState: "visible" });
    const { tare, search, storage, stored } = setup();
    tare.start({ namespace: "app", storage });
    tare.write(search, "typed");
    listeners.get("pagehide")!();
    expect(stored(search.key)).toEqual({ value: "typed" });
    tare.stop();
    expect(listeners.size).toBe(0);
    vi.unstubAllGlobals();
  });
});

describe("reset, export and import", () => {
  it("resets the value, the mode, or both, by key or scope", () => {
    const { tare, sort, zoom } = setup();
    tare.start({ storage: null });
    tare.write(sort, { ...sort.default, desc: true });
    tare.writeMode(sort, "debounce");
    tare.reset(sort, "value");
    expect(tare.read(sort)).toBe(sort.default);
    expect(tare.readMode(sort)).toBe("debounce");
    tare.writeMode(zoom, "manual");
    tare.write(zoom, 4);
    tare.reset("weapons", "mode");
    expect(tare.readMode("weapons/market/sort")).toBe("manual");
    expect(tare.readMode(zoom)).toBe("throttle");
    expect(tare.read(zoom)).toBe(4);
    tare.reset("");
    expect(tare.read(zoom)).toBe(1);
    tare.undo();
    expect(tare.read(zoom)).toBe(4);
  });

  it("exports only what is kept", () => {
    const { tare, theme, sort } = setup();
    tare.start({ storage: null });
    expect(tare.export("")).toEqual({ path: "", settings: {} });
    tare.write(theme, "light");
    tare.write(sort, { ...sort.default, by: "price" });
    tare.writeMode(sort, "debounce");
    expect(tare.export("weapons")).toEqual({
      path: "weapons",
      settings: {
        "weapons/market/sort": { value: { ...sort.default, by: "price" }, mode: "debounce" },
      },
    });
    expect(tare.export(theme)).toEqual({ path: "theme", settings: { theme: { value: "light" } } });
    expect(() => tare.export("nothing")).toThrow(/declared/);
  });

  it("imports by replacing its path, as one undo step", () => {
    const { tare, theme, sort, search } = setup();
    tare.start({ storage: null });
    tare.write(theme, "light");
    tare.write(search, "kept?");
    vi.runAllTimers();
    const report = tare.import(
      JSON.stringify({
        path: "weapons/market",
        settings: {
          "weapons/market/sort": { value: { ...sort.default, desc: true }, mode: "nope" },
          "weapons/market/gone": { value: 1 },
          theme: { value: "outside" },
        },
      }),
    );
    expect(report).toEqual({
      applied: ["weapons/market/sort"],
      dropped: ["weapons/market/gone", "theme"],
    });
    expect(tare.read(sort)).toEqual({ ...sort.default, desc: true });
    expect(tare.readMode(sort)).toBe("manual");
    expect(tare.read(search)).toBe(""); // replaced
    expect(tare.read(theme)).toBe("light"); // outside the path
    tare.undo();
    expect(tare.read(sort)).toBe(sort.default);
    expect(tare.read(search)).toBe("kept?");
  });

  it("merges when asked, per call or in the config", () => {
    const { tare, sort, search } = setup();
    tare.start({ storage: null, replace: false });
    tare.write(search, "stays");
    vi.runAllTimers();
    const value = { ...sort.default, by: "x" };
    const data = { path: "weapons", settings: { "weapons/market/sort": { value } } };
    tare.import(data);
    expect(tare.read(search)).toBe("stays");
    expect(tare.read(sort)).toEqual(value);
    tare.import(data, { replace: true });
    expect(tare.read(search)).toBe("");
  });

  it("refuses what isn't an export", () => {
    const { tare } = setup();
    tare.start({ storage: null });
    expect(() => tare.import({ settings: {} } as never)).toThrow(TypeError);
    expect(() => tare.import("[]")).toThrow(TypeError);
    expect(() => tare.import("{")).toThrow(SyntaxError);
  });
});

describe("undo and redo", () => {
  it("undoes the last change inside the path, and only its part there", () => {
    const { tare, theme, sort, zoom } = setup();
    tare.start({ storage: null });
    tare.writeMode(zoom, "manual"); // step 1: weapons
    tare.write(theme, "light"); // step 2: global
    tare.batch(() => {
      // step 3: both
      tare.write(theme, "blue");
      tare.write(sort, { ...sort.default, desc: true });
    });
    expect(tare.undo("weapons/market")).toBe(true);
    expect(tare.read(sort)).toBe(sort.default);
    expect(tare.read(theme)).toBe("blue");
    expect(tare.undo("weapons/market")).toBe(false);
    expect(tare.undo("weapons")).toBe(true);
    expect(tare.readMode(zoom)).toBe("throttle");
    expect(tare.undo()).toBe(true); // theme's part of step 3
    expect(tare.read(theme)).toBe("light");
    // Redo comes back in the order undone.
    expect(tare.redo()).toBe(true);
    expect(tare.read(theme)).toBe("blue");
    expect(tare.redo()).toBe(true);
    expect(tare.readMode(zoom)).toBe("manual");
    expect(tare.redo()).toBe(true);
    expect(tare.read(sort)).toEqual({ ...sort.default, desc: true });
    expect(tare.redo()).toBe(false);
    expect(tare.canRedo()).toBe(false);
  });

  it("drops redo on a new change, and keeps the configured number of changes", () => {
    const { tare, theme } = setup();
    const few = tare.setting("few", { default: 0, undo: 2 });
    tare.start({ storage: null, undo: 3 });
    for (const color of ["a", "b", "c", "d", "e"]) tare.write(theme, color);
    for (const count of [1, 2, 3]) tare.write(few, count);
    tare.undo(theme);
    expect(tare.canRedo(theme)).toBe(true);
    tare.write(theme, "x");
    expect(tare.canRedo(theme)).toBe(false);
    let undone = 0;
    while (tare.undo(theme)) undone++;
    expect(undone).toBe(3);
    expect(tare.read(theme)).toBe("b");
    while (tare.undo(few));
    expect(tare.read(few)).toBe(1);
  });

  it("commits what waits in a mode as a batch ends, as part of its step", () => {
    const { tare, theme, search } = setup();
    tare.start({ storage: null });
    tare.batch(() => {
      tare.write(theme, "light");
      tare.write(search, "axe");
    });
    expect(tare.read(search)).toBe("axe");
    tare.undo();
    expect(tare.read(theme)).toBe("dark");
    expect(tare.read(search)).toBe("");
    expect(tare.canUndo()).toBe(false);
  });

  it("makes a batch one step, and none where it came back", () => {
    const { tare, theme, zoom } = setup();
    tare.start({ storage: null });
    const result = tare.batch(() => {
      tare.write(theme, "a");
      tare.write(theme, "b");
      tare.writeMode(zoom, "manual");
      tare.write(zoom, 2);
      tare.write(zoom, 1);
      return "done";
    });
    expect(result).toBe("done");
    tare.undo();
    expect(tare.read(theme)).toBe("dark");
    expect(tare.readMode(zoom)).toBe("throttle");
    expect(tare.canUndo()).toBe(false);
  });
});

describe("subscribeUndo", () => {
  it("hears what can be undone or redone change inside its path, until unsubscribed", () => {
    const { tare, theme, sort, search, zoom, storage } = setup();
    tare.start({ namespace: "app", storage });
    const heard: boolean[][] = [];
    const stop = tare.subscribeUndo("weapons", () =>
      heard.push([tare.canUndo("weapons"), tare.canRedo("weapons")]),
    );
    const last = () => heard.splice(0).at(-1);
    tare.write(theme, "light"); // outside it
    tare.drive(zoom, 2); // no undo step
    tare.write(search, "axe"); // still waiting
    expect(last()).toBeUndefined();
    vi.advanceTimersByTime(300);
    expect(last()).toEqual([true, false]);
    tare.undo("weapons");
    expect(last()).toEqual([false, true]);
    tare.redo("weapons");
    expect(last()).toEqual([true, false]);
    tare.reset("weapons");
    expect(last()).toEqual([true, false]);
    stop();
    tare.write(sort, (current) => ({ ...current, desc: true }));
    expect(last()).toBeUndefined();
    expect(() => tare.subscribeUndo("nope", () => {})).toThrow(/nothing is declared/);
  });

  it("hears an undo that finds the value back already, by another tab", () => {
    const { tare, theme, storage, otherTab } = setup();
    tare.start({ namespace: "app", storage });
    tare.write(theme, "light");
    otherTab("theme");
    const changed = vi.fn();
    const undoChanged = vi.fn();
    tare.subscribe(theme, changed);
    tare.subscribeUndo(theme, undoChanged);
    expect(tare.undo(theme)).toBe(true);
    expect(tare.canUndo(theme)).toBe(false);
    expect(changed).not.toHaveBeenCalled();
    expect(undoChanged).toHaveBeenCalledOnce();
  });
});

describe("subscribe", () => {
  it("hears value and mode changes inside its path, until unsubscribed", () => {
    const { tare, theme, sort } = setup();
    tare.start({ storage: null });
    const heard: Change[] = [];
    const stop = tare.subscribe("weapons", (change) => heard.push(change));
    tare.write(theme, "light");
    const desc = { ...sort.default, desc: true };
    tare.write(sort, desc);
    tare.writeMode(sort, "debounce");
    tare.write(sort, sort.default); // debounced
    expect(heard).toEqual([
      {
        key: sort.key,
        value: desc,
        mode: "manual",
        previous: { value: sort.default, mode: "manual" },
        kept: { value: desc },
        cause: "write",
      },
      {
        key: sort.key,
        value: desc,
        mode: "debounce",
        previous: { value: desc, mode: "manual" },
        kept: { value: desc, mode: "debounce" },
        cause: "mode",
      },
    ]);
    vi.runAllTimers();
    expect(heard.at(-1)).toEqual({
      key: sort.key,
      value: sort.default,
      mode: "debounce",
      previous: { value: desc, mode: "debounce" },
      kept: { mode: "debounce" },
      cause: "write",
    });
    stop();
    tare.reset("");
    expect(heard).toHaveLength(3);
    expect(() => tare.subscribe("nothing", () => {})).toThrow(/declared/);
  });

  it("tells why", () => {
    const { tare, theme, zoom, storage, otherTab, map } = setup();
    map.set("tare:app:theme", JSON.stringify({ value: "stored" }));
    const causes: string[] = [];
    tare.subscribe("", ({ key, cause }) => causes.push(`${key} ${cause}`));
    tare.start({ namespace: "app", storage });
    tare.write(theme, "light");
    tare.drive(zoom, 2);
    tare.writeMode(zoom, "manual");
    tare.undo(zoom);
    tare.redo(zoom);
    tare.reset(theme);
    tare.import({ path: "theme", settings: { theme: { value: "imported" } } });
    otherTab("theme", { value: "elsewhere" });
    tare.setting("theme", { default: "dark", mode: "debounce" });
    tare.setting("late", { default: 0 }); // nothing stored: nothing changes, nothing heard
    expect(causes).toEqual([
      "theme load",
      "theme write",
      "weapons/viewer/zoom drive",
      "weapons/viewer/zoom mode",
      "weapons/viewer/zoom undo",
      "weapons/viewer/zoom redo",
      "theme reset",
      "theme import",
      "theme sync",
      "theme declare",
    ]);
  });

  it("reports a listener's error apart, and finishes the change", () => {
    const reported: unknown[] = [];
    vi.stubGlobal("reportError", (error: unknown) => reported.push(error));
    const { tare, theme, sort } = setup();
    tare.start({ storage: null });
    tare.batch(() => {
      tare.write(theme, "light");
      tare.write(sort, { ...sort.default, desc: true });
    });
    const heard: string[] = [];
    tare.subscribe(theme, () => {
      throw new Error("boom");
    });
    tare.subscribe("", ({ key }) => heard.push(key));
    expect(tare.undo()).toBe(true);
    expect(tare.read(theme)).toBe("dark");
    expect(tare.read(sort)).toBe(sort.default);
    expect(heard).toEqual(["theme", "weapons/market/sort"]);
    expect(reported).toEqual([new Error("boom")]);
    vi.unstubAllGlobals();
  });

  it("types the change by its setting", () => {
    const { tare, sort } = setup();
    tare.start({ storage: null });
    let by = "";
    tare.subscribe(sort, ({ value, previous }) => (by = `${previous.value.by} → ${value.by}`));
    tare.write(sort, { ...sort.default, by: "price" });
    expect(by).toBe("name → price");
  });
});
