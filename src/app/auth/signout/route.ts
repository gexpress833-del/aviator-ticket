import { NextResponse } from "next/server";

import { createClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  const supabase = await createClient();
  await supabase.auth.signOut();

  const baseUrl = new URL(request.url);
  baseUrl.pathname = "/login";
  baseUrl.search = "";

  return NextResponse.redirect(baseUrl, { status: 303 });
}
