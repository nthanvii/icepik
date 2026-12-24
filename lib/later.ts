// Code that a screen needs only after a press: a download of its own, asked
// for ahead of time and kept.
export type Later<T> = {
  // The code, once it is here.
  get: () => T | null;
  // Downloads it, once. After a failure the next call asks again.
  load: () => Promise<T>;
};

export function later<T>(download: () => Promise<T>): Later<T> {
  let here: T | null = null;
  let loading: Promise<T> | null = null;
  return {
    get: () => here,
    load: () =>
      (loading ??= download().then(
        (code) => (here = code),
        (error) => {
          loading = null;
          throw error;
        },
      )),
  };
}
