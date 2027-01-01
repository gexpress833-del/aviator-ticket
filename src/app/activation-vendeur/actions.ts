"use server";

import { redirect } from "next/navigation";

import { activateSellerWithInvite } from "@/lib/recruitment/activation";
import { createClient } from "@/lib/supabase/server";

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{40,64}$/;

export async function activateSellerAccount(formData: FormData) {
  const rawToken = String(formData.get("token") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const confirmation = String(formData.get("confirm_password") ?? "");

  if (!TOKEN_PATTERN.test(rawToken)) {
    redirect("/activation-vendeur?error=invalid");
  }

  const token = rawToken;
  const result = await activateSellerWithInvite({ token, password, confirmation });
  if (!result.ok) {
    redirect(
      `/activation-vendeur?token=${encodeURIComponent(token)}&error=${encodeURIComponent(result.error)}`,
    );
  }

  const supabase = await createClient();
  const { error: signInError } = await supabase.auth.signInWithPassword({
    email: result.email,
    password,
  });
  if (signInError) {
    console.error("[seller-activation] Auto sign-in failed", signInError.code);
    redirect("/login?password_updated=1");
  }

  redirect("/vendeur");
}
