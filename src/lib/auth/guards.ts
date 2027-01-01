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
  avatar_public_id?: string | null;
  avatar_version?: number | null;
  avatar_format?: string | null;
  first_name?: string | null;
  post_name?: string | null;
  last_name?: string | null;
  birth_date?: string | null;
  province?: string | null;
  city?: string | null;
  commune?: string | null;
  physical_address?: string | null;
  education_level?: string | null;
};

export async function loadProfile(
  supabase: SupabaseClient,
  userId: string,
) {
  return supabase
    .from("profiles")
    .select("*")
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
