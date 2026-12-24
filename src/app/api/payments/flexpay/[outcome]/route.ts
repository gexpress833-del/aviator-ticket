import { NextResponse } from "next/server";

import { handleWebhook } from "@/lib/payments/flexpay";

export async function GET(
  request: Request,
  context: { params: Promise<{ outcome: string }> },
) {
  const { outcome } = await context.params;
  const url = new URL(request.url);
  const reference = url.searchParams.get("reference");

  if (!reference) {
    return NextResponse.redirect(
      new URL("/?error=purchase", url.origin),
    );
  }

  if (process.env.PAYMENT_MODE !== "live") {
    return NextResponse.redirect(
      new URL(`/payments/mock/${encodeURIComponent(reference)}`, url.origin),
    );
  }

  try {
    const mappedOutcome =
      outcome === "approve"
        ? "success"
        : outcome === "cancel"
          ? "cancelled"
          : "failed";

    const result = await handleWebhook({
      reference,
      outcome: mappedOutcome,
    });

    if (result.status === "success") {
      return NextResponse.redirect(
        new URL(
          `/payments/confirmation/${result.ticketId}`,
          url.origin,
        ),
      );
    }

    return NextResponse.redirect(
      new URL(
        `/payments/mock/${encodeURIComponent(reference)}?result=${result.status}`,
        url.origin,
      ),
    );
  } catch (error) {
    return NextResponse.redirect(
      new URL(
        `/?error=${encodeURIComponent(
          error instanceof Error ? error.message : "payment",
        )}`,
        url.origin,
      ),
    );
  }
}
