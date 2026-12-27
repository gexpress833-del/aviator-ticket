import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";
import {
  parseMoneyToMinorUnits,
  type WalletCurrency,
} from "@/lib/wallets/format-money";

export async function hasConfirmedPaymentForTicket(
  ticketId: string,
  ticketTotalPrice: string,
  currency: WalletCurrency,
) {
  const admin = createAdminClient();
  const { data: payment, error } = await admin
    .from("payment_attempts")
    .select(
      "reference, order_number, provider_reference, total_price, currency",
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
      && payment.currency === currency
      && parseMoneyToMinorUnits(payment.total_price)
        === parseMoneyToMinorUnits(ticketTotalPrice),
  );
}
