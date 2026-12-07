/**
 * How writes reach a setting. Every setting is in one mode at a time; the mode accepts one write
 * method and decides when a write is committed (reaches memory, listeners and storage at once).
 * A new mode is one more entry in MODES, reading its own options.
 */

export interface ModeOptions {
  /** debounce: how long a value must rest before it is committed. Default 300 ms. */
  readonly debounceWait?: number;
  /** throttle: the most often a driven value is committed. Default 500 ms. */
  readonly throttleWait?: number;
}

export const MODE_DEFAULTS: Required<ModeOptions> = { debounceWait: 300, throttleWait: 500 };

/** One setting's mode at work. */
export interface Runner {
  write(value: unknown): void;
  /** The value written last: what waits, or `committed` where nothing does. */
  latest(committed: unknown): unknown;
  /** Commits what is waiting, now. */
  flush(): void;
  /** Drops what is waiting. */
  cancel(): void;
}

export interface Mode {
  /** The write method it accepts: `write` (the viewer, the app) or `drive` (an outside source). */
  readonly writtenBy: "write" | "drive";
  /** Whether its commits are undo steps. */
  readonly undo: boolean;
  start(commit: (value: unknown) => void, options: () => Required<ModeOptions>): Runner;
}

const NOTHING = Symbol("nothing");

const manual: Mode = {
  writtenBy: "write",
  undo: true,
  start: (commit) => ({
    write: commit,
    latest: (committed) => committed,
    flush: () => {},
    cancel: () => {},
  }),
};

/** Commits once the value has rested for `debounceWait`. */
const debounce: Mode = {
  writtenBy: "write",
  undo: true,
  start: (commit, options) => {
    let waiting: unknown = NOTHING;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const cancel = () => {
      clearTimeout(timer);
      timer = undefined;
      waiting = NOTHING;
    };
    const flush = () => {
      const value = waiting;
      cancel();
      if (value !== NOTHING) commit(value);
    };
    return {
      write: (value) => {
        waiting = value;
        clearTimeout(timer);
        timer = setTimeout(flush, options().debounceWait);
      },
      latest: (committed) => (waiting === NOTHING ? committed : waiting),
      flush,
      cancel,
    };
  },
};

/** Commits the first value at once, then the latest at most once per `throttleWait`. */
const throttle: Mode = {
  writtenBy: "drive",
  undo: false,
  start: (commit, options) => {
    let waiting: unknown = NOTHING;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const flush = () => {
      const value = waiting;
      waiting = NOTHING;
      if (value !== NOTHING) commit(value);
    };
    const tick = () => {
      if (waiting === NOTHING) {
        timer = undefined;
        return;
      }
      flush();
      timer = setTimeout(tick, options().throttleWait);
    };
    return {
      write: (value) => {
        if (timer !== undefined) {
          waiting = value;
          return;
        }
        commit(value);
        timer = setTimeout(tick, options().throttleWait);
      },
      latest: (committed) => (waiting === NOTHING ? committed : waiting),
      flush,
      cancel: () => {
        clearTimeout(timer);
        timer = undefined;
        waiting = NOTHING;
      },
    };
  },
};

export const MODES = { manual, debounce, throttle } satisfies Record<string, Mode>;

export type ModeName = keyof typeof MODES;

export const isModeName = (value: unknown): value is ModeName =>
  typeof value === "string" && Object.hasOwn(MODES, value);
