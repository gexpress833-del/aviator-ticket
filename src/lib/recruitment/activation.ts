import "server-only";

import { createHash } from "node:crypto";

import { isMissingRecruitmentSchemaError } from "@/lib/recruitment/schema";
import { createAdminClient } from "@/lib/supabase/admin";

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{40,64}$/;

export type InviteState =
  | { state: "ready"; email: string; expiresAt: string }
  | { state: "invalid" }
  | { state: "expired" }
  | { state: "used" }
  | { state: "revoked" }
  | { state: "already_active" }
  | { state: "unavailable" };

type InviteRow = {
  id: string;
  application_id: string;
  user_id: string;
  email: string;
  expires_at: string;
  used_at: string | null;
  revoked_at: string | null;
};

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function evaluateInvite(invite: InviteRow, profile: { is_active: boolean } | null): InviteState {
  if (invite.revoked_at) return { state: "revoked" };
  if (invite.used_at) return { state: "used" };
  if (Date.parse(invite.expires_at) <= Date.now()) return { state: "expired" };
  if (!profile) return { state: "invalid" };
  if (profile.is_active) return { state: "already_active" };
  return { state: "ready", email: invite.email, expiresAt: invite.expires_at };
}

async function loadInvite(token: string) {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("seller_invites")
    .select("id, application_id, user_id, email, expires_at, used_at, revoked_at")
    .eq("token_hash", hashToken(token))
    .maybeSingle();

  if (error) {
    if (isMissingRecruitmentSchemaError(error)) {
      return { kind: "unavailable" as const };
    }
    console.error("[seller-activation] Invite lookup failed", error.code);
    return { kind: "unavailable" as const };
  }
  if (!data) return { kind: "invalid" as const };

  const invite = data as InviteRow;
  const { data: profile, error: profileError } = await admin
    .from("profiles")
    .select("id, role, is_active")
    .eq("id", invite.user_id)
    .maybeSingle();
  if (profileError) {
    if (isMissingRecruitmentSchemaError(profileError)) {
      return { kind: "unavailable" as const };
    }
    console.error("[seller-activation] Profile lookup failed", profileError.code);
    return { kind: "unavailable" as const };
  }
  if (!profile || profile.role !== "vendeur") {
    return { kind: "invalid" as const };
  }
  return { kind: "found" as const, admin, invite, profile };
}

export async function inspectSellerInvite(token: string | null | undefined): Promise<InviteState> {
  if (!token || !TOKEN_PATTERN.test(token)) return { state: "invalid" };
  try {
    const result = await loadInvite(token);
    if (result.kind === "unavailable") return { state: "unavailable" };
    if (result.kind === "invalid") return { state: "invalid" };
    return evaluateInvite(result.invite, result.profile);
  } catch (error) {
    console.error(
      "[seller-activation] Inspection failed",
      error instanceof Error ? error.name : "unknown-error",
    );
    return { state: "unavailable" };
  }
}

export type ActivationFailure =
  | "invalid"
  | "expired"
  | "used"
  | "revoked"
  | "already_active"
  | "unavailable"
  | "password_length"
  | "password_mismatch"
  | "password_weak"
  | "rate_limited"
  | "update_failed";

type AttemptBucket = { count: number; resetAt: number };
const attemptBuckets = new Map<string, AttemptBucket>();
const ATTEMPT_WINDOW_MS = 15 * 60_000;
const ATTEMPT_MAX = 10;

function isAttemptLimited(key: string): boolean {
  const now = Date.now();
  for (const [bucketKey, bucket] of attemptBuckets) {
    if (bucket.resetAt <= now) attemptBuckets.delete(bucketKey);
  }
  if (attemptBuckets.size > 5_000) attemptBuckets.clear();
  const existing = attemptBuckets.get(key);
  if (existing && existing.count >= ATTEMPT_MAX && existing.resetAt > now) {
    return true;
  }
  attemptBuckets.set(key, {
    count: existing && existing.resetAt > now ? existing.count + 1 : 1,
    resetAt: existing && existing.resetAt > now ? existing.resetAt : now + ATTEMPT_WINDOW_MS,
  });
  return false;
}

export function validateActivationPassword(
  password: string,
  confirmation: string,
  email: string,
): ActivationFailure | null {
  if (password.length < 8 || password.length > 128) return "password_length";
  if (password !== confirmation) return "password_mismatch";
  const localPart = email.split("@")[0]?.toLowerCase() ?? "";
  if (
    password.toLowerCase() === email.toLowerCase()
    || (localPart.length >= 4 && password.toLowerCase().includes(localPart))
  ) {
    return "password_weak";
  }
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    return "password_weak";
  }
  return null;
}

export type ActivationOutcome =
  | { ok: true; email: string; userId: string }
  | { ok: false; error: ActivationFailure };

export async function activateSellerWithInvite(input: {
  token: string | null | undefined;
  password: string;
  confirmation: string;
}): Promise<ActivationOutcome> {
  const { token, password, confirmation } = input;
  if (!token || !TOKEN_PATTERN.test(token)) {
    return { ok: false, error: "invalid" };
  }
  const tokenKey = hashToken(token).slice(0, 24);
  if (isAttemptLimited(tokenKey)) {
    return { ok: false, error: "rate_limited" };
  }

  let loaded: Awaited<ReturnType<typeof loadInvite>>;
  try {
    loaded = await loadInvite(token);
  } catch (error) {
    console.error(
      "[seller-activation] Load failed",
      error instanceof Error ? error.name : "unknown-error",
    );
    return { ok: false, error: "unavailable" };
  }
  if (loaded.kind === "unavailable") return { ok: false, error: "unavailable" };
  if (loaded.kind === "invalid") return { ok: false, error: "invalid" };

  const { admin, invite, profile } = loaded;
  if (profile.is_active) return { ok: false, error: "already_active" };
  if (invite.revoked_at) return { ok: false, error: "revoked" };
  if (invite.used_at) return { ok: false, error: "used" };
  if (Date.parse(invite.expires_at) <= Date.now()) return { ok: false, error: "expired" };

  const passwordError = validateActivationPassword(password, confirmation, invite.email);
  if (passwordError) return { ok: false, error: passwordError };

  const nowIso = new Date().toISOString();

  // Vérifier que le compte Auth lié correspond bien à l'invitation.
  const { data: authUserData, error: authUserError } = await admin.auth.admin.getUserById(
    invite.user_id,
  );
  if (authUserError || !authUserData?.user) {
    console.error("[seller-activation] Auth user lookup failed", authUserError?.code);
    return { ok: false, error: "invalid" };
  }
  if ((authUserData.user.email ?? "").trim().toLowerCase() !== invite.email.trim().toLowerCase()) {
    console.error("[seller-activation] Invite email mismatch");
    return { ok: false, error: "invalid" };
  }

  // Réserver l'invitation de façon atomique pour empêcher toute double utilisation.
  const { data: claimed, error: claimError } = await admin
    .from("seller_invites")
    .update({ used_at: nowIso })
    .eq("id", invite.id)
    .is("used_at", null)
    .is("revoked_at", null)
    .gt("expires_at", nowIso)
    .select("id")
    .maybeSingle();

  if (claimError) {
    console.error("[seller-activation] Invite claim failed", claimError.code);
    return { ok: false, error: "update_failed" };
  }
  if (!claimed) {
    return { ok: false, error: "used" };
  }

  async function releaseClaim() {
    await admin
      .from("seller_invites")
      .update({ used_at: null })
      .eq("id", invite.id)
      .eq("used_at", nowIso);
  }

  const { error: passwordErrorResult } = await admin.auth.admin.updateUserById(invite.user_id, {
    password,
    email_confirm: true,
    user_metadata: { activation_completed_at: nowIso },
  });
  if (passwordErrorResult) {
    console.error("[seller-activation] Password update failed", passwordErrorResult.code);
    await releaseClaim();
    if (
      passwordErrorResult.code === "weak_password"
      || (passwordErrorResult.message ?? "").toLowerCase().includes("password")
    ) {
      return { ok: false, error: "password_weak" };
    }
    return { ok: false, error: "update_failed" };
  }

  const { data: activated, error: activateError } = await admin
    .from("profiles")
    .update({ is_active: true, updated_at: nowIso })
    .eq("id", invite.user_id)
    .eq("role", "vendeur")
    .select("id")
    .maybeSingle();

  if (activateError || !activated) {
    console.error(
      "[seller-activation] Profile activation failed",
      activateError?.code ?? "no-row",
    );
    await releaseClaim();
    return { ok: false, error: "update_failed" };
  }

  await admin.from("audit_logs").insert({
    actor_id: invite.user_id,
    action: "seller_activation_completed",
    entity_type: "seller_invite",
    entity_id: invite.id,
    metadata: {
      application_id: invite.application_id,
      user_id: invite.user_id,
    },
  });

  return { ok: true, email: invite.email, userId: invite.user_id };
}
