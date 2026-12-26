import { redirect } from "next/navigation";
import type { SupabaseClient } from "@supabase/supabase-js";

import { createClient } from "@/lib/supabase/server";

export type ProfileRole = "admin" | "vendeur" | "verificateur";

export type AuthProfile = {
  id: string;
  role: ProfileRole;
  is_active: boolean;
  display_name: string | null;
  phone: string | null;
  points_balance: number;
  max_unsettled_cash: number;
};

export async function loadProfile(
  supabase: SupabaseClient,
  userId: string,
) {
  return supabase
    .from("profiles")
    .select(
      "id, role, is_active, display_name, phone, points_balance, max_unsettled_cash",
    )
    .eq("id", userId)
    .maybeSingle();
}

export async function requireAuth() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { data: profile, error } = await loadProfile(supabase, user.id);

  if (error) {
    console.error(
      "[auth] Profile query failed",
      error.code,
      error.message,
    );
    redirect("/login?error=profile");
  }

  if (!profile) {
    redirect("/login?error=profile");
  }

  if (!profile.is_active) {
    redirect("/login?error=disabled");
  }

  return {
    supabase,
    user,
    profile: profile as AuthProfile,
  };
}

export async function requireRole(allowedRoles: ProfileRole[]) {
  const context = await requireAuth();

  if (!allowedRoles.includes(context.profile.role)) {
    redirect("/");
  }

  return context;
}
