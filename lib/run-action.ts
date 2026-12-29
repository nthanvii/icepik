import type { ActionResult } from "@/lib/action-result";

// Server actions return their errors as values. They throw only when the
// request itself fails: most often Vercel's firewall rate limit, or no
// connection.
export async function runAction<T>(action: () => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  try {
    return await action();
  } catch (error) {
    // Something failed inside the action: Next.js marks such an error.
    if (typeof error === "object" && error !== null && "digest" in error) return { ok: false, code: "generic" };
    return { ok: false, code: navigator.onLine ? "rateLimited" : "offline" };
  }
}
