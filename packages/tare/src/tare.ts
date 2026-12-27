/**
 * A registry of settings. Each is declared with a key (global like "theme", or a scope path like
 * "weapons/market/sort") and a default. Only what deviates from the declaration is kept, in
 * memory and in storage. Everything below takes a key or a scope path; "" is everything.
 */
import { equal, isRecord, sameKind, type Json } from "./json.ts";
import {
  isModeName,
  MODE_DEFAULTS,
  MODES,
  type ModeName,
  type ModeOptions,
  type Runner,
} from "./modes.ts";

/** A declared setting: pass it where a key goes, for its value's type. */
export interface Setting<T> {
  readonly key: string;
  readonly default: T;
}

export interface SettingOptions<T> extends ModeOptions {
  /** JSON only: it is what storage and exports compare against. */
  readonly default: T;
  /** The mode it starts in. Default "manual". */
  readonly mode?: ModeName;
  /** Changes kept for undo. Default: the config's. */
  readonly undo?: number;
}

/** What is kept of a key: only what deviates from its declaration, a value whole. */
export interface Kept {
  readonly value?: Json;
  readonly mode?: ModeName;
}

/** What export gives and import takes: a path and what is kept inside it. */
export interface Exported {
  readonly path: string;
  readonly settings: Readonly<Record<string, Kept>>;
}

/** Why a value or mode changed. */
export type Cause =
  /** `write`, committed by manual or debounce. */
  | "write"
  /** `drive`, committed by throttle. */
  | "drive"
  /** `writeMode`. */
  | "mode"
  | "reset"
  | "import"
  | "undo"
  | "redo"
  /** Another tab. */
  | "sync"
  /** Read from storage: at start, or for a setting declared after it. */
  | "load"
  /** Declared again with another default or mode (a hot reload). */
  | "declare";

/** What listeners hear: a key's value or mode changed, how it was, and why. */
export interface Change<T = unknown> {
  readonly key: string;
  readonly value: T;
  readonly mode: ModeName;
  readonly previous: { readonly value: T; readonly mode: ModeName };
  /** What deviates from the declaration now, as storage and export hold it; {} where nothing. */
  readonly kept: Kept;
  readonly cause: Cause;
}

/** localStorage's shape, plus writes from elsewhere (another tab). */
export interface SyncStorage {
  readonly length: number;
  key(index: number): string | null;
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
  /** Calls back with the key written elsewhere, or null when everything was cleared. */
  subscribe?(listener: (key: string | null) => void): () => void;
}

interface Options extends ModeOptions {
  /** Changes kept per key for undo. Default 50. */
  readonly undo?: number;
  /** Import replaces its path: keys it doesn't hold go back to their defaults. Default true. */
  readonly replace?: boolean;
  /** At start, deletes what storage keeps in the namespace for keys nothing declares. Default
   * false: a tab still on an older version would delete what a newer one keeps. */
  readonly prune?: boolean;
}

/** Kept in storage under the app's namespace (localStorage by default), or in memory only. */
export type Config = Options &
  (
    | {
        /** The app's name, so that apps on one origin keep apart; no ":". Each key is stored as
         * `tare:<namespace>:<key>`. */
        readonly namespace: string;
        /** Default: localStorage, following other tabs. */
        readonly storage?: SyncStorage;
      }
    | {
        readonly namespace?: string;
        /** Memory only. */
        readonly storage: null;
      }
  );

/** A declared setting, or a key or scope path. */
export type Target = Setting<unknown> | string;

export interface Tare {
  /** Declares a setting. Every setting must be declared before `start`. */
  setting<T>(key: string, options: SettingOptions<T>): Setting<T>;
  /** Loads what storage keeps for the declared keys and follows other tabs. Call once, after every
   * setting is declared. */
  start(config: Config): void;
  /** Commits what waits and lets go of storage, other tabs and the page; `start` may follow. */
  stop(): void;
  /** A key's value (its default where nothing deviates), or `{ key: value }` for a scope. */
  read<T>(setting: Setting<T>): T;
  read(path: string): unknown;
  /** A key's mode, or `{ key: mode }` for a scope. */
  readMode(setting: Setting<unknown>): ModeName;
  readMode(path: string): ModeName | Readonly<Record<string, ModeName>>;
  /** For manual and debounce. In another mode it changes nothing and returns false. */
  write<T>(setting: Setting<T>, value: NoInfer<T> | ((current: T) => NoInfer<T>)): boolean;
  write(key: string, value: unknown): boolean;
  /** For throttle. In another mode it changes nothing and returns false. */
  drive<T>(setting: Setting<T>, value: NoInfer<T> | ((current: T) => NoInfer<T>)): boolean;
  drive(key: string, value: unknown): boolean;
  writeMode(target: Target, mode: ModeName): void;
  /** Back to the declared value, mode, or both. */
  reset(target: Target, what?: "value" | "mode" | "both"): void;
  /** Only what is kept, never defaults. */
  export(target: Target): Exported;
  /** One undo step. Keys that aren't declared, or lie outside its path, are dropped. */
  import(
    data: Exported | string,
    options?: { readonly replace?: boolean },
  ): { readonly applied: readonly string[]; readonly dropped: readonly string[] };
  /** Every change inside is one undo step; what waits in a mode is committed as it ends. */
  batch<R>(fn: () => R): R;
  /** Takes back the last change inside the target (of a bulk change, only its part there). */
  undo(target?: Target): boolean;
  redo(target?: Target): boolean;
  canUndo(target?: Target): boolean;
  canRedo(target?: Target): boolean;
  /** Hears every change of a value or mode inside the target: how it is, how it was, and why. */
  subscribe<T>(setting: Setting<T>, listener: (change: Change<T>) => void): () => void;
  subscribe(path: string, listener: (change: Change) => void): () => void;
  /** Hears when what `undo` or `redo` would do inside the target changes, even where no value did:
   * for showing `canUndo` and `canRedo`. */
  subscribeUndo(target: Target, listener: () => void): () => void;
}

interface Step {
  readonly step: number;
  readonly before: Kept;
  readonly after: Kept;
  /** Which undo took it back, for redo. */
  readonly undone?: number;
}

/** A listener, and the path it hears. */
interface Watcher<Heard extends unknown[]> {
  readonly path: string;
  readonly listener: (...heard: Heard) => void;
}

interface Entry {
  readonly key: string;
  /** The scopes holding it. */
  readonly within: readonly string[];
  setting: Setting<unknown>;
  options: SettingOptions<unknown>;
  kept: Kept;
  value: unknown;
  runner: Runner;
  past: Step[];
  future: Step[];
}

const KEY = /^[^/]+(?:\/[^/]+)*$/;
const NAMESPACE = /^[^:]+$/;

// Bundlers put the mode in for process.env.NODE_ENV (Vite in dev and build alike). In a browser
// without one there is no process, and no warnings.
declare const process: { readonly env: { readonly NODE_ENV?: string } };
const DEV = (() => {
  try {
    return process.env.NODE_ENV !== "production";
  } catch {
    return false;
  }
})();

/** A listener's error, thrown apart from the change, so that it still reaches everything else. */
const report = (error: unknown) => {
  if (typeof reportError === "function") reportError(error);
  else
    queueMicrotask(() => {
      throw error;
    });
};

/** Whether `key` lies in `path` ("" holds everything). */
const inPath = (key: string, path: string): boolean =>
  path === "" || key === path || key.startsWith(`${path}/`);

/** The scopes holding `key`, outermost first ("" holds everything). */
const scopesOf = (key: string): string[] => {
  const parts = key.split("/");
  return parts.map((_, i) => parts.slice(0, i).join("/"));
};

const pathOf = (target: Target): string => (typeof target === "string" ? target : target.key);

const withField = (kept: Kept, field: keyof Kept, value: unknown): Kept => {
  const next: Record<string, unknown> = { ...kept };
  if (value === undefined) delete next[field];
  else next[field] = value;
  return next as Kept;
};

const isEmpty = (kept: Kept) => Object.keys(kept).length === 0;

/** `kept` with `value`, whole; without one where it equals the default. */
const withValue = (kept: Kept, value: unknown, { setting }: Entry): Kept =>
  withField(kept, "value", equal(value, setting.default) ? undefined : value);

/** The value kept, or the default where none is. */
const valueOf = ({ kept, setting }: Entry): unknown =>
  kept.value === undefined ? setting.default : kept.value;

/** localStorage with other tabs' writes; undefined where there is none or it is blocked. */
const browserStorage = (): SyncStorage | undefined => {
  let local: Storage;
  try {
    if (typeof window === "undefined" || !window.localStorage) return undefined;
    local = window.localStorage;
  } catch {
    return undefined;
  }
  return {
    get length() {
      return local.length;
    },
    key: (index) => local.key(index),
    getItem: (key) => local.getItem(key),
    setItem: (key, value) => local.setItem(key, value),
    removeItem: (key) => local.removeItem(key),
    subscribe: (listener) => {
      const onStorage = (event: StorageEvent) => {
        if (event.storageArea === local) listener(event.key);
      };
      window.addEventListener("storage", onStorage);
      return () => window.removeEventListener("storage", onStorage);
    },
  };
};

export const createTare = (): Tare => {
  const entries = new Map<string, Entry>();
  /** The keys in each scope that holds any, in the order they were declared. */
  const scopes = new Map<string, string[]>();
  const listeners = new Set<Watcher<[Change]>>();
  const undoListeners = new Set<Watcher<[]>>();
  /** What each scope's last read gave, and whether anything in it changed since. */
  type ScopeRead = { stale: boolean; values: Readonly<Record<string, unknown>> };
  const scopeReads = { value: new Map<string, ScopeRead>(), mode: new Map<string, ScopeRead>() };
  let config: Config = { storage: null };
  let storage: SyncStorage | undefined;
  /** Before every key in storage: "tare:<namespace>:". */
  let prefix = "";
  let started = false;
  /** What `start` set up, to let go of at `stop`. */
  const stops: (() => void)[] = [];
  /** Keys whose stored deviation prune deleted at start. */
  const pruned = new Set<string>();
  let steps = 0;
  let undos = 0;
  let batchStep: number | undefined;
  /** Entries written inside the current batch, committed as it ends. */
  let batchWritten: Set<Entry> | undefined;
  let storageWarned = false;
  const warned = new Set<string>();

  /** Warns once per message, in development. */
  const devWarn = (message: string, ...details: unknown[]) => {
    if (!DEV || warned.has(message)) return;
    warned.add(message);
    console.warn(`tare: ${message}`, ...details);
  };

  const declaredMode = (entry: Entry): ModeName => entry.options.mode ?? "manual";
  const modeOf = (entry: Entry): ModeName => entry.kept.mode ?? declaredMode(entry);
  const modeOptions = (entry: Entry) =>
    Object.fromEntries(
      Object.entries(MODE_DEFAULTS).map(([name, fallback]) => {
        const option = name as keyof ModeOptions;
        return [name, entry.options[option] ?? config[option] ?? fallback];
      }),
    ) as Required<ModeOptions>;

  const keysIn = (path: string): string[] => {
    const keys = entries.has(path) ? [path] : (scopes.get(path) ?? []);
    if (keys.length === 0 && path !== "") throw new Error(`tare: nothing is declared at "${path}"`);
    return [...keys];
  };
  const entryOf = (target: Target): Entry => {
    const entry = entries.get(pathOf(target));
    if (!entry) throw new Error(`tare: "${pathOf(target)}" is not a declared key`);
    return entry;
  };
  const flush = (keys: readonly string[]) => {
    for (const key of keys) entries.get(key)!.runner.flush();
  };

  // ── Listeners and storage ──────────────────────────────────────────────────────────────
  const stateOf = (entry: Entry): Change["previous"] => ({
    value: entry.value,
    mode: modeOf(entry),
  });

  const watch = <Heard extends unknown[]>(
    watchers: Set<Watcher<Heard>>,
    target: Target,
    listener: (...heard: Heard) => void,
  ) => {
    const watcher = { path: pathOf(target), listener };
    keysIn(watcher.path); // throws where nothing is declared
    watchers.add(watcher);
    return () => {
      watchers.delete(watcher);
    };
  };

  /** Tells the listeners whose path holds the entry. One that throws keeps neither the others nor
   * the rest of a bulk change from happening; its error is reported. */
  const tell = <Heard extends unknown[]>(
    watchers: ReadonlySet<Watcher<Heard>>,
    { key }: Entry,
    ...heard: Heard
  ) => {
    for (const { path, listener } of [...watchers]) {
      if (!inPath(key, path)) continue;
      try {
        listener(...heard);
      } catch (error) {
        report(error);
      }
    }
  };

  /** Tells of a change, where the value or the mode did change. */
  const emit = (entry: Entry, previous: Change["previous"], cause: Cause) => {
    const { value, mode } = stateOf(entry);
    if (value === previous.value && mode === previous.mode) return;
    tell(listeners, entry, { key: entry.key, value, mode, previous, kept: entry.kept, cause });
  };

  const persist = (entry: Entry) => {
    if (!storage) return;
    const name = prefix + entry.key;
    try {
      if (isEmpty(entry.kept)) storage.removeItem(name);
      else storage.setItem(name, JSON.stringify(entry.kept));
    } catch (error) {
      if (!storageWarned)
        console.warn("tare: storage refused a write; values stay in memory", error);
      storageWarned = true;
    }
  };

  /** What a stored or imported deviation keeps; undefined where it isn't one at all. Its value only
   * where it is the default's kind. */
  const normalize = (entry: Entry, raw: unknown): Kept | undefined => {
    if (!isRecord(raw)) return undefined;
    let kept: Kept = {};
    if (raw.value !== undefined) {
      if (sameKind(raw.value, entry.setting.default)) kept = withValue(kept, raw.value, entry);
      else devWarn(`"${entry.key}": dropped what was kept, not its default's kind`, raw.value);
    }
    if (isModeName(raw.mode) && raw.mode !== declaredMode(entry))
      kept = withField(kept, "mode", raw.mode);
    return kept;
  };

  /** The scopes holding the entry are read again; any other's last read still holds. */
  const touch = ({ within }: Entry) => {
    for (const scope of within)
      for (const reads of [scopeReads.value, scopeReads.mode]) {
        const last = reads.get(scope);
        if (last) last.stale = true;
      }
  };

  // ── Changing what is kept ──────────────────────────────────────────────────────────────
  const run = (entry: Entry): Runner => {
    const mode = MODES[modeOf(entry)];
    return mode.start(
      (value) => commit(entry, value, mode.undo, mode.writtenBy),
      () => modeOptions(entry),
    );
  };

  /** Makes `kept` the entry's: its value, its mode, storage, listeners. */
  const apply = (entry: Entry, kept: Kept, cause: Cause, store = true) => {
    if (equal(kept, entry.kept)) return;
    const previous = stateOf(entry);
    entry.kept = kept;
    const value = valueOf(entry);
    if (!equal(value, entry.value)) entry.value = value;
    touch(entry);
    if (modeOf(entry) !== previous.mode) {
      entry.runner.cancel();
      entry.runner = run(entry);
    }
    if (store) persist(entry);
    emit(entry, previous, cause);
  };

  const record = (entry: Entry, before: Kept, after: Kept) => {
    const step = batchStep ?? ++steps;
    const last = entry.past.at(-1);
    if (last?.step === step) {
      // The same step again (a batch): one change from where it began, none if it came back.
      if (equal(last.before, after)) entry.past.pop();
      else entry.past[entry.past.length - 1] = { step, before: last.before, after };
    } else {
      entry.past.push({ step, before, after });
      const limit = entry.options.undo ?? config.undo ?? 50;
      if (entry.past.length > limit) entry.past.splice(0, entry.past.length - limit);
    }
    entry.future = [];
  };

  /** A mode's commit of a written or driven value. */
  const commit = (entry: Entry, value: unknown, undoable: boolean, cause: Cause) => {
    const kept = withValue(entry.kept, value, entry);
    if (equal(kept, entry.kept)) return;
    if (undoable) record(entry, entry.kept, kept);
    apply(entry, kept, cause);
    if (undoable) tell(undoListeners, entry);
  };

  /** A change made at once (a reset, an import, a mode switch), as part of the current step. */
  const change = (entry: Entry, next: (kept: Kept) => Kept, cause: Cause) => {
    const kept = next(entry.kept);
    if (equal(kept, entry.kept)) return;
    record(entry, entry.kept, kept);
    apply(entry, kept, cause);
    tell(undoListeners, entry);
  };

  const batch = <R>(fn: () => R): R => {
    if (batchStep !== undefined) return fn();
    batchStep = ++steps;
    const written = (batchWritten = new Set());
    try {
      return fn();
    } finally {
      batchWritten = undefined;
      // What a mode holds back is committed now, as part of the step.
      for (const entry of written) entry.runner.flush();
      batchStep = undefined;
    }
  };

  /** Reads what storage keeps for the entry. A load (not a sync) puts back what normalizing
   * changed. */
  const load = (entry: Entry, cause: "load" | "sync") => {
    if (!storage) return;
    const raw = storage.getItem(prefix + entry.key);
    let parsed: unknown = {};
    try {
      if (raw !== null) parsed = JSON.parse(raw);
    } catch {
      parsed = undefined;
    }
    const kept = normalize(entry, parsed) ?? {};
    apply(entry, kept, cause, false);
    if (cause === "load" && raw !== (isEmpty(kept) ? null : JSON.stringify(kept))) persist(entry);
  };

  /** A write or drive. An updater gets the value written last, even one still waiting. */
  const send = (target: Target, value: unknown, method: "write" | "drive"): boolean => {
    const entry = entryOf(target);
    const mode = modeOf(entry);
    const accepts = MODES[mode].writtenBy;
    if (accepts !== method) {
      devWarn(`${method}("${entry.key}") changed nothing: in ${mode} mode it takes ${accepts}`);
      return false;
    }
    const latest = entry.runner.latest(entry.value);
    entry.runner.write(
      typeof value === "function" ? (value as (current: unknown) => unknown)(latest) : value,
    );
    batchWritten?.add(entry);
    return true;
  };

  // ── Declaring and starting ─────────────────────────────────────────────────────────────
  const setting = <T>(key: string, options: SettingOptions<T>): Setting<T> => {
    if (!KEY.test(key))
      throw new Error(`tare: "${key}" isn't a key: parts joined by "/", none empty`);
    if (options.mode !== undefined && !isModeName(options.mode))
      throw new Error(`tare: there is no mode "${String(options.mode)}"`);
    const declared: Setting<T> = Object.freeze({ key, default: options.default });
    const existing = entries.get(key);
    if (existing) {
      // Declared again (a hot reload): the new default and options; what is kept stays.
      const previous = stateOf(existing);
      const keptBefore = existing.kept;
      existing.setting = declared;
      existing.options = options;
      existing.kept = normalize(existing, existing.kept) ?? {};
      if (started && !equal(existing.kept, keptBefore)) persist(existing);
      const value = valueOf(existing);
      if (!equal(value, existing.value)) existing.value = value;
      touch(existing);
      if (modeOf(existing) !== previous.mode) {
        existing.runner.cancel();
        existing.runner = run(existing);
      }
      emit(existing, previous, "declare");
      return declared;
    }
    const within = scopesOf(key);
    const other = scopes.get(key)?.[0] ?? within.find((scope) => entries.has(scope));
    if (other !== undefined)
      throw new Error(`tare: "${key}" and "${other}" can't both be keys: one would hold the other`);
    const entry: Entry = {
      key,
      within,
      setting: declared,
      options,
      kept: {},
      value: options.default,
      runner: {
        write: () => {},
        latest: (committed) => committed,
        flush: () => {},
        cancel: () => {},
      },
      past: [],
      future: [],
    };
    entry.runner = run(entry);
    entries.set(key, entry);
    for (const scope of within) {
      const keys = scopes.get(scope);
      if (keys) keys.push(key);
      else scopes.set(scope, [key]);
    }
    touch(entry);
    if (started) {
      if (pruned.has(key))
        devWarn(`"${key}" was declared after start, when prune had deleted what was kept for it`);
      load(entry, "load");
    }
    return declared;
  };

  const start = (options: Config) => {
    if (started) throw new Error("tare: started already");
    if (options.storage !== null && !NAMESPACE.test(options.namespace ?? ""))
      throw new Error(`tare: start needs the app's namespace (without ":"), or storage: null`);
    config = options;
    storage = options.storage === undefined ? browserStorage() : (options.storage ?? undefined);
    prefix = `tare:${options.namespace}:`;
    started = true;
    if (storage) {
      if (options.prune) {
        const names: string[] = [];
        for (let index = 0; index < storage.length; index++) {
          const name = storage.key(index);
          if (name?.startsWith(prefix)) names.push(name);
        }
        for (const name of names) {
          const key = name.slice(prefix.length);
          if (entries.has(key)) continue;
          storage.removeItem(name);
          pruned.add(key);
        }
      }
      for (const entry of entries.values()) load(entry, "load");
      const unsubscribe = storage.subscribe?.((name) => {
        if (name === null) for (const entry of entries.values()) load(entry, "sync");
        else if (name.startsWith(prefix)) {
          const entry = entries.get(name.slice(prefix.length));
          if (entry) load(entry, "sync");
        }
      });
      if (unsubscribe) stops.push(unsubscribe);
    }
    if (typeof window !== "undefined") {
      // What modes hold back reaches storage before the page goes.
      const flushAll = () => flush([...entries.keys()]);
      const onVisibility = () => {
        if (document.visibilityState === "hidden") flushAll();
      };
      window.addEventListener("pagehide", flushAll);
      document.addEventListener("visibilitychange", onVisibility);
      stops.push(() => {
        window.removeEventListener("pagehide", flushAll);
        document.removeEventListener("visibilitychange", onVisibility);
      });
    }
  };

  const stop = () => {
    if (!started) return;
    for (const entry of entries.values()) {
      entry.runner.flush();
      entry.runner.cancel();
    }
    for (const release of stops.splice(0)) release();
    storage = undefined;
    started = false;
  };

  // ── Reading ────────────────────────────────────────────────────────────────────────────
  /** A scope's values or modes, the same object while none of them changes (for React). */
  const readScope = (path: string, of: "value" | "mode"): Readonly<Record<string, unknown>> => {
    const last = scopeReads[of].get(path);
    if (last && !last.stale) return last.values;
    const keys = keysIn(path);
    const read = (key: string) => {
      const entry = entries.get(key)!;
      return of === "value" ? entry.value : modeOf(entry);
    };
    if (
      last &&
      Object.keys(last.values).length === keys.length &&
      keys.every((key) => Object.hasOwn(last.values, key) && last.values[key] === read(key))
    ) {
      last.stale = false;
      return last.values;
    }
    const values = Object.fromEntries(keys.map((key) => [key, read(key)]));
    scopeReads[of].set(path, { stale: false, values });
    return values;
  };

  const lastOf = (keys: readonly string[], of: (entry: Entry) => number | undefined) =>
    Math.max(-1, ...keys.map((key) => of(entries.get(key)!) ?? -1));

  return {
    setting,
    start,
    stop,
    read: ((target: Target) => {
      const entry = entries.get(pathOf(target));
      return entry ? entry.value : readScope(pathOf(target), "value");
    }) as Tare["read"],
    readMode: ((target: Target) => {
      const entry = entries.get(pathOf(target));
      return entry ? modeOf(entry) : readScope(pathOf(target), "mode");
    }) as Tare["readMode"],
    write: ((target: Target, value: unknown) => send(target, value, "write")) as Tare["write"],
    drive: ((target: Target, value: unknown) => send(target, value, "drive")) as Tare["drive"],
    writeMode: (target, mode) => {
      if (!isModeName(mode)) throw new Error(`tare: there is no mode "${String(mode)}"`);
      const keys = keysIn(pathOf(target));
      flush(keys);
      batch(() => {
        for (const key of keys) {
          const entry = entries.get(key)!;
          change(
            entry,
            (kept) => withField(kept, "mode", mode === declaredMode(entry) ? undefined : mode),
            "mode",
          );
        }
      });
    },
    reset: (target, what = "both") => {
      const keys = keysIn(pathOf(target));
      flush(keys);
      batch(() => {
        for (const key of keys)
          change(
            entries.get(key)!,
            (kept) => (what === "both" ? {} : withField(kept, what, undefined)),
            "reset",
          );
      });
    },
    export: (target) => {
      const path = pathOf(target);
      const settings: Record<string, Kept> = {};
      for (const key of keysIn(path)) {
        const { kept } = entries.get(key)!;
        if (!isEmpty(kept)) settings[key] = kept;
      }
      return { path, settings };
    },
    import: (data, options = {}) => {
      const parsed: unknown = typeof data === "string" ? JSON.parse(data) : data;
      if (!isRecord(parsed) || typeof parsed.path !== "string" || !isRecord(parsed.settings))
        throw new TypeError("tare: not an export: it needs a path and settings");
      const path = parsed.path;
      const settings = parsed.settings;
      const keys = keysIn(path);
      const replace = options.replace ?? config.replace ?? true;
      const applied: string[] = [];
      const dropped: string[] = [];
      flush(keys);
      batch(() => {
        for (const [key, raw] of Object.entries(settings)) {
          const entry = entries.get(key);
          const kept = entry && inPath(key, path) ? normalize(entry, raw) : undefined;
          if (!entry || !kept) {
            dropped.push(key);
            continue;
          }
          change(entry, () => kept, "import");
          applied.push(key);
        }
        if (replace)
          for (const key of keys)
            if (!applied.includes(key)) change(entries.get(key)!, () => ({}), "import");
      });
      return { applied, dropped };
    },
    batch,
    undo: (target = "") => {
      const keys = keysIn(pathOf(target));
      flush(keys);
      const step = lastOf(keys, (entry) => entry.past.at(-1)?.step);
      if (step < 0) return false;
      const undone = ++undos;
      for (const key of keys) {
        const entry = entries.get(key)!;
        const last = entry.past.at(-1);
        if (last?.step !== step) continue;
        entry.past.pop();
        entry.future.push({ ...last, undone });
        apply(entry, last.before, "undo");
        tell(undoListeners, entry);
      }
      return true;
    },
    redo: (target = "") => {
      const keys = keysIn(pathOf(target));
      flush(keys);
      const undone = lastOf(keys, (entry) => entry.future.at(-1)?.undone);
      if (undone < 0) return false;
      for (const key of keys) {
        const entry = entries.get(key)!;
        const last = entry.future.at(-1);
        if (last?.undone !== undone) continue;
        entry.future.pop();
        entry.past.push({ step: last.step, before: last.before, after: last.after });
        apply(entry, last.after, "redo");
        tell(undoListeners, entry);
      }
      return true;
    },
    canUndo: (target = "") =>
      keysIn(pathOf(target)).some((key) => entries.get(key)!.past.length > 0),
    canRedo: (target = "") =>
      keysIn(pathOf(target)).some((key) => entries.get(key)!.future.length > 0),
    subscribe: ((target: Target, listener: (change: Change) => void) =>
      watch(listeners, target, listener)) as Tare["subscribe"],
    subscribeUndo: (target, listener) => watch(undoListeners, target, listener),
  };
};

/** The page's registry. */
export const tare = createTare();

/** Declares a setting in the page's registry. */
export const setting = tare.setting;
