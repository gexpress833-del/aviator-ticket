import { connection, NextResponse } from "next/server";

import { requireApiRole } from "@/lib/auth/route-guards";
import {
  buildSignedCloudinaryUrl,
  fetchCloudinaryAsset,
  isCloudinaryConfigured,
} from "@/lib/recruitment/cloudinary";
import { isMissingRecruitmentSchemaError } from "@/lib/recruitment/schema";
import { createAdminClient } from "@/lib/supabase/admin";

const noStore = {
  "Cache-Control": "private, no-store, max-age=0",
  "X-Robots-Tag": "noindex, nofollow",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
};

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(request: Request) {
  await connection();

  const auth = await requireApiRole(["admin", "vendeur", "verificateur"]);
  if ("error" in auth) return auth.error;

  if (!isCloudinaryConfigured()) {
    return new NextResponse(null, { status: 404, headers: noStore });
  }

  const requestUrl = new URL(request.url);
  const requestedUserId = requestUrl.searchParams.get("user_id")?.trim();
  let targetUserId = auth.userId;

  if (requestedUserId && requestedUserId !== auth.userId) {
    if (auth.profile.role !== "admin" || !UUID_PATTERN.test(requestedUserId)) {
      return new NextResponse(null, { status: 403, headers: noStore });
    }
    targetUserId = requestedUserId;
  }

  const admin = createAdminClient();
  const { data: profile, error } = await admin
    .from("profiles")
    .select("avatar_public_id, avatar_version, avatar_format")
    .eq("id", targetUserId)
    .maybeSingle();

  if (error) {
    if (isMissingRecruitmentSchemaError(error)) {
      return new NextResponse(null, { status: 404, headers: noStore });
    }
    console.error("[profile-avatar] Lookup failed", error.code);
    return new NextResponse(null, { status: 500, headers: noStore });
  }

  if (!profile?.avatar_public_id) {
    return new NextResponse(null, { status: 404, headers: noStore });
  }

  const signedUrl = buildSignedCloudinaryUrl({
    publicId: profile.avatar_public_id,
    version: profile.avatar_version,
    format: profile.avatar_format ?? "jpg",
    transformation: "c_fill,g_face,w_320,h_320,q_auto",
  });
  if (!signedUrl) {
    return new NextResponse(null, { status: 404, headers: noStore });
  }

  try {
    const upstream = await fetchCloudinaryAsset(signedUrl);
    if (!upstream.ok) {
      return new NextResponse(null, { status: 404, headers: noStore });
    }
    const contentType = upstream.headers.get("content-type") ?? "image/jpeg";
    if (!contentType.startsWith("image/")) {
      return new NextResponse(null, { status: 502, headers: noStore });
    }
    const body = await upstream.arrayBuffer();
    return new NextResponse(body, {
      status: 200,
      headers: {
        ...noStore,
        "Content-Type": contentType,
        "Content-Disposition": "inline",
      },
    });
  } catch (error) {
    console.error(
      "[profile-avatar] Fetch failed",
      error instanceof Error ? error.name : "unknown-error",
    );
    return new NextResponse(null, { status: 502, headers: noStore });
  }
}
