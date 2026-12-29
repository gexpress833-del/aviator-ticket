import { NextResponse } from "next/server";

import { createAdminClient } from "@/lib/supabase/admin";
import { getRealFlexPayMode } from "@/lib/payments/flexpay-real";

export async function POST(request: Request) {
  if (getRealFlexPayMode() === "disabled") {
    return NextResponse.json(
      { error: "Webhook FlexPay réel désactivé." },
      { status: 501 },
    );
  }

  const secret = process.env.FLEXPAY_WEBHOOK_SECRET?.trim();
  if (secret) {
    const authorization = request.headers.get("authorization")?.trim();
    if (authorization !== `Bearer ${secret}`) {
      return NextResponse.json(
        { error: "Webhook FlexPay non autorisé." },
        { status: 401 },
      );
    }
  }

  let payload: Record<string, unknown>;
  try {
    payload = await request.json() as Record<string, unknown>;
  } catch {
    return NextResponse.json(
      { error: "Payload FlexPay invalide." },
      { status: 400 },
    );
  }

  const reference =
    typeof payload.reference === "string"
      ? payload.reference.trim()
      : "";
  const orderNumber =
    typeof payload.orderNumber === "string"
      ? payload.orderNumber.trim()
      : "";
  const code = String(payload.code ?? "");
  if (!reference && !orderNumber) {
    return NextResponse.json(
      { error: "Référence FlexPay requise." },
      { status: 400 },
    );
  }

  const admin = createAdminClient();
  let attemptReference = reference;
  if (!attemptReference) {
    const { data: attempt } = await admin
      .from("payment_attempts")
      .select("reference")
      .eq("order_number", orderNumber)
      .eq("provider", "flexpay")
      .maybeSingle();
    attemptReference = attempt?.reference ?? "";
  }
  if (!attemptReference) {
    return NextResponse.json(
      { error: "Demande FlexPay introuvable." },
      { status: 404 },
    );
  }

  const outcome =
    code === "0"
      ? "success"
      : code === "1"
        ? "failed"
        : "pending";
  if (outcome === "pending") {
    return NextResponse.json({
      idempotent: true,
      status: "pending",
      reference: attemptReference,
    });
  }

  const { data, error } = await admin.rpc("confirm_flexpay_payment", {
    p_reference: attemptReference,
    p_outcome: outcome,
    p_order_number: orderNumber || null,
    p_provider_reference:
      typeof payload.provider_reference === "string"
        ? payload.provider_reference
        : null,
    p_payload: payload,
  });
  if (error) {
    return NextResponse.json(
      { error: `Confirmation FlexPay impossible : ${error.message}` },
      { status: 400 },
    );
  }

  return NextResponse.json(data);
}
