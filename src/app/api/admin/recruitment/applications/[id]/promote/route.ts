import { connection, NextResponse } from "next/server";

import {
  getRequestOrigin,
  noStoreJsonHeaders,
  requireApiRole,
} from "@/lib/auth/route-guards";
import {
  promoteApplicationToSeller,
  RecruitmentActionError,
} from "@/lib/recruitment/promote";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  await connection();

  const auth = await requireApiRole(["admin"]);
  if ("error" in auth) return auth.error;

  const { id } = await context.params;
  if (!UUID_PATTERN.test(id)) {
    return NextResponse.json(
      { ok: false, error: "Candidature invalide." },
      { status: 400, headers: noStoreJsonHeaders },
    );
  }

  try {
    await request.json().catch(() => ({}));
  } catch {
    // The promotion action itself does not depend on the request body.
  }

  try {
    const result = await promoteApplicationToSeller({
      applicationId: id,
      adminId: auth.profile.id,
      origin: getRequestOrigin(request),
    });
    return NextResponse.json(
      { ok: true, ...result },
      { headers: noStoreJsonHeaders },
    );
  } catch (error) {
    if (error instanceof RecruitmentActionError) {
      return NextResponse.json(
        { ok: false, error: error.message, code: error.code },
        { status: error.status, headers: noStoreJsonHeaders },
      );
    }
    console.error(
      "[recruitment-promote] Unexpected failure",
      error instanceof Error ? error.name : "unknown-error",
    );
    return NextResponse.json(
      { ok: false, error: "La promotion a échoué. Réessaie plus tard." },
      { status: 500, headers: noStoreJsonHeaders },
    );
  }
}
