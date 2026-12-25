// Resolves when the browser has nothing better to do, at the latest after two
// seconds. Safari has no requestIdleCallback: a moment later, then.
export const idle = () =>
  new Promise<void>((resolve) => {
    if ("requestIdleCallback" in window) requestIdleCallback(() => resolve(), { timeout: 2000 });
    else setTimeout(resolve, 200);
  });
