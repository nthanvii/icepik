import { useSyncExternalStore } from "react";

// A yes or no that only the parts of the screen that read it (useFlag) are
// drawn again for, not the component that keeps and changes it.
export type Flag = ReturnType<typeof createFlag>;

export function createFlag() {
  let on = false;
  const listeners = new Set<() => void>();
  return {
    get: () => on,
    set: (next: boolean) => {
      if (next === on) return;
      on = next;
      listeners.forEach((listener) => listener());
    },
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}

export const useFlag = (flag: Flag) => useSyncExternalStore(flag.subscribe, flag.get, () => false);
