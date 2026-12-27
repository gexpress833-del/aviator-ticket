import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";

export type PaymentOutcome =
  | "success"
  | "failed"
  | "expired"
  | "cancelled";

export type PaymentInitiation = {
  reference: string;
  ticketId: string;
  ticketCode: string;
  amountUsd: number;
};

export type PaymentConfirmation = {
  idempotent: boolean;
  status: PaymentOutcome;
  ticketId: string;
  reference: string;
  reconciliationRequired: boolean;
};

const paymentOutcomes: PaymentOutcome[] = [
  "success",
  "failed",
  "expired",
  "cancelled",
];

function assertMockMode() {
  const mode = process.env.PAYMENT_MODE?.trim().toLowerCase();
  if (mode && mode !== "mock") {
    throw new Error(
      "Seul le mode mock est activé. FlexPay réel reste désactivé jusqu'à validation de sa documentation officielle.",
    );
  }
}

export async function initiatePayment(input: {
  eventId: string;
  tierId: string;
  buyerName: string;
  buyerPhone: string;
}): Promise<PaymentInitiation> {
  assertMockMode();

  const admin = createAdminClient();
  const { data, error } = await admin.rpc("initiate_mock_payment", {
    p_event_id: input.eventId,
    p_tier_id: input.tierId,
    p_buyer_name: input.buyerName,
    p_buyer_phone: input.buyerPhone,
  });

  if (error) {
    throw new Error(`Impossible d'initier le paiement : ${error.message}`);
  }

  const result = data as {
    reference: string;
    ticket_id: string;
    ticket_code: string;
    amount_usd: number;
  };

  return {
    reference: result.reference,
    ticketId: result.ticket_id,
    ticketCode: result.ticket_code,
    amountUsd: Number(result.amount_usd),
  };
}

export async function verifyPayment(reference: string) {
  assertMockMode();

  const admin = createAdminClient();
  const { data, error } = await admin
    .from("payment_attempts")
    .select("reference, status, ticket_id, amount_usd, channel")
    .eq("reference", reference)
    .maybeSingle();

  if (error) {
    throw new Error(`Impossible de vérifier le paiement : ${error.message}`);
  }

  return data;
}

export async function confirmMockPayment(
  reference: string,
  outcome: PaymentOutcome,
  webhook = false,
): Promise<PaymentConfirmation> {
  assertMockMode();

  const admin = createAdminClient();
  const { data, error } = await admin.rpc("confirm_mock_payment", {
    p_reference: reference,
    p_outcome: outcome,
    p_webhook: webhook,
  });

  if (error) {
    throw new Error(`Impossible de confirmer le paiement : ${error.message}`);
  }

  const result = data as {
    idempotent: boolean;
    status: PaymentOutcome;
    ticket_id: string;
    reference: string;
    reconciliation_required?: boolean;
  };

  return {
    idempotent: Boolean(result.idempotent),
    status: result.status,
    ticketId: result.ticket_id,
    reference: result.reference,
    reconciliationRequired: result.reconciliation_required === true,
  };
}

export async function handleWebhook(payload: {
  reference?: string;
  outcome?: PaymentOutcome;
}) {
  assertMockMode();

  const reference = payload.reference?.trim();
  if (!reference) {
    throw new Error("Référence de paiement requise.");
  }

  if (!payload.outcome || !paymentOutcomes.includes(payload.outcome)) {
    throw new Error("Résultat de paiement invalide.");
  }

  return confirmMockPayment(reference, payload.outcome, true);
}
