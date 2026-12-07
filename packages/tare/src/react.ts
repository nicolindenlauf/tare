/** React: a key's value or mode, or a scope's, rendered again whenever it changes. */
import { useCallback, useSyncExternalStore } from "react";
import type { ModeName } from "./modes.ts";
import { tare, type Setting, type Tare, type Target } from "./tare.ts";

export interface Hooks {
  /** `read` that renders again on change. */
  useRead<T>(setting: Setting<T>): T;
  useRead(path: string): unknown;
  /** `readMode` that renders again on change. */
  useReadMode(setting: Setting<unknown>): ModeName;
  useReadMode(path: string): ModeName | Readonly<Record<string, ModeName>>;
}

/** The hooks for a registry of `createTare` (the page's own are exported below). */
export const createHooks = (registry: Tare): Hooks => {
  const useTare = <R>(target: Target, read: () => R): R => {
    const subscribe = useCallback(
      (onChange: () => void) => registry.subscribe(target as string, onChange),
      [target],
    );
    return useSyncExternalStore(subscribe, read, read);
  };
  return {
    useRead: (target: Target) => useTare(target, () => registry.read(target as string)),
    useReadMode: (target: Target) => useTare(target, () => registry.readMode(target as string)),
  } as Hooks;
};

export const { useRead, useReadMode } = createHooks(tare);
