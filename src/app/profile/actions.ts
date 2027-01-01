"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { requireAuth } from "@/lib/auth/guards";
import { normalizePhone } from "@/lib/recruitment/validation";

export async function updateOwnProfile(formData: FormData) {
  const { supabase, user } = await requireAuth();
  const displayName = String(formData.get("display_name") ?? "").trim();
  const rawPhone = String(formData.get("phone") ?? "").trim();

  if (!displayName) {
    redirect("/profile?error=name");
  }
  if (displayName.length > 100) {
    redirect("/profile?error=name_length");
  }
  if (rawPhone.length > 30) {
    redirect("/profile?error=phone_length");
  }

  let phone: string | null = null;
  if (rawPhone) {
    phone = normalizePhone(rawPhone);
    if (!phone) {
      redirect("/profile?error=phone_invalid");
    }
  }

  const { data, error } = await supabase
    .from("profiles")
    .update({
      display_name: displayName,
      phone,
    })
    .eq("id", user.id)
    .select("id")
    .maybeSingle();

  if (error) {
    if (error.code === "23505") {
      redirect("/profile?error=phone_taken");
    }
    console.error("[profile] Personal information update failed", error.message);
    redirect("/profile?error=save");
  }
  if (!data) {
    console.error("[profile] No profile row updated for authenticated user");
    redirect("/profile?error=save");
  }

  revalidatePath("/profile");
  revalidatePath("/");
  redirect("/profile?updated=1");
}
