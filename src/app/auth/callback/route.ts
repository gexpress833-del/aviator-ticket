import { NextResponse, type NextRequest } from "next/server";

import { createClient } from "@/lib/supabase/server";

function safeNextPath(value: string | null) {
  if (
    !value
    || !value.startsWith("/")
    || value.startsWith("//")
    || value.includes("\\")
  ) return "/";
  return value;
}

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  const nextPath = safeNextPath(request.nextUrl.searchParams.get("next"));

  if (!code) {
    return NextResponse.redirect(new URL("/login?error=recovery", request.url));
  }

  try {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) {
      console.error("[auth-callback] Recovery code exchange failed", error.code);
      return NextResponse.redirect(new URL("/login?error=recovery", request.url));
    }

    return NextResponse.redirect(new URL(nextPath, request.url));
  } catch (error) {
    console.error(
      "[auth-callback] Recovery callback failed",
      error instanceof Error ? error.message : "unknown-error",
    );
    return NextResponse.redirect(new URL("/login?error=recovery", request.url));
  }
}
