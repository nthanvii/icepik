import { unstable_isUnrecognizedActionError as isUnknownAction } from "next/navigation";
import type { ActionResult } from "@/lib/action-result";

// Server actions return their errors as values. They throw only when the
// request itself fails: most often Vercel's firewall rate limit, or no
// connection.
export async function runAction<T>(action: () => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  try {
    return await action();
  } catch (error) {
    // A newer version of the site no longer has this page's actions.
    if (isUnknownAction(error)) return { ok: false, code: "outdated" };
    // Something failed inside the action: Next.js marks such an error.
    if (typeof error === "object" && error !== null && "digest" in error) return { ok: false, code: "generic" };
    // The request, or its answer, broke off: fetch() throws a TypeError then,
    // and a refusal is a plain Error. navigator.onLine alone doesn't tell: it
    // stays true on a weak signal, or on wifi without internet.
    const lost = !navigator.onLine || error instanceof TypeError;
    return { ok: false, code: lost ? "offline" : "rateLimited" };
  }
}
