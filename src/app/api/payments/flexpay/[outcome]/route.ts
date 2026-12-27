import { NextResponse } from "next/server";

export async function GET(
  request: Request,
  context: { params: Promise<{ outcome: string }> },
) {
  const { outcome } = await context.params;
  const url = new URL(request.url);
  const reference = url.searchParams.get("reference");

  if (!reference || !["approve", "cancel", "decline"].includes(outcome)) {
    return NextResponse.redirect(new URL("/?error=purchase", url.origin));
  }

  const configuredMode = process.env.PAYMENT_MODE?.trim().toLowerCase();
  if (configuredMode && configuredMode !== "mock") {
    return NextResponse.redirect(new URL("/?error=purchase", url.origin));
  }

  return NextResponse.redirect(
    new URL(`/payments/mock/${encodeURIComponent(reference)}`, url.origin),
  );
}
