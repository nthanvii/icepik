"use server";

// "Forgot password?" for saved accounts, using the recovery key shown when the
// account was saved. No email or phone is involved.
//
// Same rules as sightings.ts: check every argument, never console.log the
// input (it holds a password and a recovery key), and return errors as values.
// This action uses the secret key through lib/supabase/admin.ts.
//
// Usage from the reset screen:
//   const result = await resetPasswordWithRecoveryKey({ username, recoveryKey, newPassword });
//   if (result.ok) show result.data.newRecoveryKey once, then sign in with the
//   new password (with a fresh CAPTCHA token: each token works only once).

import type { ActionResult } from "@/lib/action-result";
import type { ErrorCode } from "@/lib/errors";
import { checkPassword, checkUsername, normalizeUsername } from "@/lib/accounts";
import { createAdminClient } from "@/lib/supabase/admin";

type AdminClient = NonNullable<ReturnType<typeof createAdminClient>>;
type ResetResult = ActionResult<{ newRecoveryKey: string }>;

// Unknown usernames and wrong keys get one answer: recoveryNoMatch.

export async function resetPasswordWithRecoveryKey(input: {
  username: string;
  recoveryKey: string;
  newPassword: string;
}): Promise<ResetResult> {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    return { ok: false, code: "generic" };
  }
  const username = typeof input.username === "string" ? normalizeUsername(input.username) : "";
  const recoveryKey = typeof input.recoveryKey === "string" ? input.recoveryKey : "";
  const newPassword = typeof input.newPassword === "string" ? input.newPassword : "";

  if (checkUsername(username) || recoveryKey.length === 0 || recoveryKey.length > 64) {
    return { ok: false, code: "recoveryNoMatch" };
  }
  const passwordProblem = checkPassword(newPassword);
  if (passwordProblem) return { ok: false, code: passwordProblem };

  // Only Vercel's Production environment has the secret key.
  const admin = createAdminClient();
  if (!admin) return { ok: false, code: "resetUnavailable" };

  const { data: userId, error } = await admin.rpc("check_recovery_key", {
    p_username: username,
    p_key: recoveryKey,
  });
  if (error) return { ok: false, code: "generic" };
  if (!userId) return { ok: false, code: "recoveryNoMatch" };

  return setPasswordAndReplaceKey(admin, userId, newPassword);
}

async function setPasswordAndReplaceKey(
  admin: AdminClient,
  userId: string,
  newPassword: string,
): Promise<ResetResult> {
  // Sets the password and ends every session for this account, including on a
  // lost or seized phone. A device that's already signed in can still read and
  // post until its access token expires (the JWT expiry, 1 hour by default),
  // but it can't make a recovery key or delete the account.
  const { error: passwordError } = await admin.auth.admin.updateUserById(userId, {
    password: newPassword,
  });
  if (passwordError) {
    const code: ErrorCode = passwordError.code === "weak_password" ? "passwordWeakReset" : "generic";
    return { ok: false, code };
  }

  // Replace the used key, trying twice. The password has already changed, so
  // if both tries fail, say so. Whether the used key still works isn't known:
  // the first try may have replaced it, and only its answer got lost.
  for (let attempt = 0; attempt < 2; attempt++) {
    const { data: newRecoveryKey, error: keyError } = await admin.rpc("replace_recovery_key", {
      p_user_id: userId,
    });
    if (!keyError && newRecoveryKey) return { ok: true, data: { newRecoveryKey } };
  }
  return { ok: false, code: "recoveryKeyNotReplaced" };
}
