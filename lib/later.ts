// Code that a screen can do without at first: a download of its own, asked
// for ahead of time and kept.
import { useSyncExternalStore } from "react";

export type Later<T> = {
  // The code, once it is here.
  get: () => T | null;
  // Downloads it, once. After a failure the next call asks again.
  load: () => Promise<T>;
  subscribe: (listener: () => void) => () => void;
};

export function later<T>(download: () => Promise<T>): Later<T> {
  let here: T | null = null;
  let loading: Promise<T> | null = null;
  const listeners = new Set<() => void>();
  return {
    get: () => here,
    load: () =>
      (loading ??= download().then(
        (code) => {
          here = code;
          listeners.forEach((listener) => listener());
          return code;
        },
        (error) => {
          loading = null;
          throw error;
        },
      )),
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

// The code once it is here, and null until then.
export function useLater<T>(code: Later<T>): T | null {
  return useSyncExternalStore(code.subscribe, code.get, () => null);
}
