/** React: a key's value or mode, or a scope's, and whether there is something to undo or redo,
 * rendered again whenever it changes. */
import { useCallback, useSyncExternalStore } from "react";
import type { ModeName } from "./modes.ts";
import { tare, type Setting, type Tare, type Target } from "./tare.ts";

export interface Hooks {
  /** `read` that renders again when a value inside the path changes: read what is shown, no wider. */
  useRead<T>(setting: Setting<T>): T;
  useRead(path: string): unknown;
  /** `readMode` that renders again when a mode inside the path changes. */
  useReadMode(setting: Setting<unknown>): ModeName;
  useReadMode(path: string): ModeName | Readonly<Record<string, ModeName>>;
  /** `canUndo` that renders again when it changes. */
  useCanUndo(target?: Target): boolean;
  /** `canRedo` that renders again when it changes. */
  useCanRedo(target?: Target): boolean;
}

/** The hooks for a registry of `createTare` (the page's own are exported below). */
export const createHooks = (registry: Tare): Hooks => {
  const { subscribe, subscribeUndo } = registry;
  const useTare = <R>(
    hear: (path: string, onChange: () => void) => () => void,
    target: Target,
    read: () => R,
  ): R => {
    const listen = useCallback(
      (onChange: () => void) => hear(target as string, onChange),
      [hear, target],
    );
    return useSyncExternalStore(listen, read, read);
  };
  return {
    useRead: (target: Target) => useTare(subscribe, target, () => registry.read(target as string)),
    useReadMode: (target: Target) =>
      useTare(subscribe, target, () => registry.readMode(target as string)),
    useCanUndo: (target = "") => useTare(subscribeUndo, target, () => registry.canUndo(target)),
    useCanRedo: (target = "") => useTare(subscribeUndo, target, () => registry.canRedo(target)),
  } as Hooks;
};

export const { useRead, useReadMode, useCanUndo, useCanRedo } = createHooks(tare);
