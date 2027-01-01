import "server-only";

import { NextResponse } from "next/server";

import { loadProfile, type AuthProfile, type ProfileRole } from "@/lib/auth/guards";
import { createClient } from "@/lib/supabase/server";

export const noStoreJsonHeaders = {
  "Cache-Control": "private, no-store, max-age=0",
  "X-Robots-Tag": "noindex, nofollow",
  "Referrer-Policy": "no-referrer",
};

export async function requireApiRole(allowedRoles: ProfileRole[]): Promise<
  | { profile: AuthProfile; userId: string }
  | { error: NextResponse }
> {
  const supabase = await createClient();
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    return {
      error: NextResponse.json(
        { ok: false, error: "Authentification requise." },
        { status: 401, headers: noStoreJsonHeaders },
      ),
    };
  }

  const { data: profile, error: profileError } = await loadProfile(supabase, user.id);
  if (profileError || !profile || !profile.is_active) {
    return {
      error: NextResponse.json(
        { ok: false, error: "Compte inactif ou introuvable." },
        { status: 403, headers: noStoreJsonHeaders },
      ),
    };
  }

  if (!allowedRoles.includes(profile.role as ProfileRole)) {
    return {
      error: NextResponse.json(
        { ok: false, error: "Accès refusé." },
        { status: 403, headers: noStoreJsonHeaders },
      ),
    };
  }

  return { profile: profile as AuthProfile, userId: user.id };
}

export function getRequestOrigin(request: Request): string {
  const configured = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (configured) {
    try {
      return new URL(configured).origin;
    } catch {
      // Fall back to request headers when the configured URL is invalid.
    }
  }
  const forwardedHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const host = forwardedHost || request.headers.get("host")?.trim();
  if (host) {
    const forwardedProto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
    const proto =
      forwardedProto === "http" || forwardedProto === "https"
        ? forwardedProto
        : host.startsWith("localhost") || host.startsWith("127.0.0.1")
          ? "http"
          : "https";
    return `${proto}://${host}`;
  }
  return new URL(request.url).origin;
}
