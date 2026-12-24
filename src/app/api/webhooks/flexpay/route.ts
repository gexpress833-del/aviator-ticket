import { NextResponse } from "next/server";

import { handleWebhook } from "@/lib/payments/flexpay";

export async function POST(request: Request) {
  try {
    const payload = (await request.json()) as {
      reference?: string;
      outcome?: "success" | "failed" | "cancelled";
      code?: string | number;
      orderNumber?: string;
      provider_reference?: string;
    };
    const result = await handleWebhook(payload);

    return NextResponse.json(result);
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Webhook de paiement invalide.",
      },
      { status: 400 },
    );
  }
}
