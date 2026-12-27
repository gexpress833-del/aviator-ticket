import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";
import { assertMockPaymentsAvailable } from "@/lib/payments/payment-config";

export type PaymentOutcome =
  | "success"
  | "failed"
  | "expired"
  | "cancelled";

export type PaymentInitiation = {
  reference: string;
  ticketId: string;
  ticketCode: string;
  currency: "USD" | "CDF";
  totalPrice: string;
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

export async function initiatePayment(input: {
  eventId: string;
  tierId: string;
  currency: "USD" | "CDF";
  buyerName: string;
  buyerPhone: string;
}): Promise<PaymentInitiation> {
  assertMockPaymentsAvailable();
  const admin = createAdminClient();
  const { data, error } = await admin.rpc("initiate_multicurrency_mock_payment", {
    p_event_id: input.eventId,
    p_tier_id: input.tierId,
    p_currency: input.currency,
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
    currency: "USD" | "CDF";
    total_price: string;
  };
  return {
    reference: result.reference,
    ticketId: result.ticket_id,
    ticketCode: result.ticket_code,
    currency: result.currency,
    totalPrice: result.total_price,
  };
}

export async function verifyPayment(reference: string) {
  assertMockPaymentsAvailable();
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("payment_attempts")
    .select("reference, status, ticket_id, total_price, currency, channel")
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
  assertMockPaymentsAvailable();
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

export async function handleMockWebhook(payload: {
  reference?: string;
  outcome?: PaymentOutcome;
}) {
  assertMockPaymentsAvailable();
  const reference = payload.reference?.trim();
  if (!reference) throw new Error("Référence de paiement requise.");
  if (!payload.outcome || !paymentOutcomes.includes(payload.outcome)) {
    throw new Error("Résultat de paiement invalide.");
  }
  return confirmMockPayment(reference, payload.outcome, true);
}
