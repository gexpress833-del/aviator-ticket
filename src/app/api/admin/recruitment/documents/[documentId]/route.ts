import { connection, NextResponse } from "next/server";

import { requireApiRole } from "@/lib/auth/route-guards";
import {
  buildSignedCloudinaryUrl,
  fetchCloudinaryAsset,
  isCloudinaryConfigured,
} from "@/lib/recruitment/cloudinary";
import { isMissingRecruitmentSchemaError } from "@/lib/recruitment/schema";
import { createAdminClient } from "@/lib/supabase/admin";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const noStore = {
  "Cache-Control": "private, no-store, max-age=0",
  "X-Robots-Tag": "noindex, nofollow",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "Content-Security-Policy": "default-src 'none'; sandbox",
};

export async function GET(
  _request: Request,
  context: { params: Promise<{ documentId: string }> },
) {
  await connection();

  const auth = await requireApiRole(["admin"]);
  if ("error" in auth) return auth.error;

  const { documentId } = await context.params;
  if (!UUID_PATTERN.test(documentId)) {
    return NextResponse.json(
      { error: "Document invalide." },
      { status: 400, headers: noStore },
    );
  }
  if (!isCloudinaryConfigured()) {
    return NextResponse.json(
      { error: "Stockage documentaire non configuré." },
      { status: 503, headers: noStore },
    );
  }

  const admin = createAdminClient();
  const { data: document, error } = await admin
    .from("application_documents")
    .select(
      "cloudinary_public_id, cloudinary_version, cloudinary_format, mime_type, document_type",
    )
    .eq("id", documentId)
    .maybeSingle();

  if (error) {
    if (isMissingRecruitmentSchemaError(error)) {
      return NextResponse.json(
        { error: "Document introuvable." },
        { status: 404, headers: noStore },
      );
    }
    console.error("[recruitment-document] Lookup failed", error.code);
    return NextResponse.json(
      { error: "Document momentanément indisponible." },
      { status: 500, headers: noStore },
    );
  }
  if (!document) {
    return NextResponse.json(
      { error: "Document introuvable." },
      { status: 404, headers: noStore },
    );
  }

  const signedUrl = buildSignedCloudinaryUrl({
    publicId: document.cloudinary_public_id,
    version: document.cloudinary_version,
    format: document.cloudinary_format,
  });
  if (!signedUrl) {
    return NextResponse.json(
      { error: "Stockage documentaire non configuré." },
      { status: 503, headers: noStore },
    );
  }

  try {
    const upstream = await fetchCloudinaryAsset(signedUrl);
    if (!upstream.ok) {
      console.error("[recruitment-document] Upstream fetch failed", upstream.status);
      return NextResponse.json(
        { error: "Document introuvable ou expiré." },
        { status: 404, headers: noStore },
      );
    }
    const contentType = upstream.headers.get("content-type") ?? "application/octet-stream";
    if (!contentType.startsWith("image/")) {
      return NextResponse.json(
        { error: "Type de document invalide." },
        { status: 502, headers: noStore },
      );
    }
    const body = await upstream.arrayBuffer();
    const extension = document.cloudinary_format === "png"
      ? "png"
      : document.cloudinary_format === "webp"
        ? "webp"
        : "jpg";
    return new NextResponse(body, {
      status: 200,
      headers: {
        ...noStore,
        "Content-Type": contentType,
        "Content-Disposition": `inline; filename="${document.document_type}-${documentId}.${extension}"`,
      },
    });
  } catch (error) {
    console.error(
      "[recruitment-document] Fetch failed",
      error instanceof Error ? error.name : "unknown-error",
    );
    return NextResponse.json(
      { error: "Document momentanément indisponible." },
      { status: 502, headers: noStore },
    );
  }
}
