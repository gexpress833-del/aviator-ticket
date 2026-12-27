import { NextResponse } from "next/server";
import { assertMockPaymentsAvailable } from "@/lib/payments/payment-config";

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

  try {
    assertMockPaymentsAvailable();
  } catch {
    return NextResponse.redirect(new URL("/?error=purchase", url.origin));
  }

  return NextResponse.redirect(
    new URL(`/payments/mock/${encodeURIComponent(reference)}`, url.origin),
  );
}
