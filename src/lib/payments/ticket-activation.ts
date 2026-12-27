import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";

export async function hasConfirmedPaymentForTicket(
  ticketId: string,
  ticketAmountUsd: number,
) {
  const admin = createAdminClient();
  const { data: payment, error } = await admin
    .from("payment_attempts")
    .select(
      "reference, order_number, provider_reference, amount_usd, currency",
    )
    .eq("ticket_id", ticketId)
    .eq("status", "success")
    .maybeSingle();

  if (error) {
    throw new Error(
      `Impossible de vérifier le paiement du billet : ${error.message}`,
    );
  }

  return Boolean(
    payment
      && payment.reference.trim()
      && payment.order_number?.trim()
      && payment.provider_reference?.trim()
      && payment.currency === "USD"
      && Number(payment.amount_usd) === ticketAmountUsd,
  );
}
