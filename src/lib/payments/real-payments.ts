import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";
import {
  assertRealFlexPayEnabled,
  initiateRealFlexPayMobileMoney,
  checkRealFlexPayTransaction,
  mapRealFlexPayCheckStatus,
} from "@/lib/payments/flexpay-real";

function appUrl() {
  const value =
    process.env.FLEXPAY_APP_URL?.trim()
    || process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (!value) {
    throw new Error("FLEXPAY_APP_URL ou NEXT_PUBLIC_APP_URL est requis.");
  }
  return value.replace(/\/$/, "");
}

export async function initiatePublicRealPayment(input: {
  eventId: string;
  tierId: string;
  currency: "USD" | "CDF";
  buyerName: string;
  buyerPhone: string;
}) {
  assertRealFlexPayEnabled();
  const admin = createAdminClient();
  const { data, error } = await admin.rpc(
    "initiate_multicurrency_mock_payment",
    {
      p_event_id: input.eventId,
      p_tier_id: input.tierId,
      p_currency: input.currency,
      p_buyer_name: input.buyerName,
      p_buyer_phone: input.buyerPhone,
    },
  );
  if (error) {
    throw new Error(`Impossible d'initier la demande locale : ${error.message}`);
  }
  const result = data as {
    reference: string;
    ticket_id: string;
    ticket_code: string;
    currency: "USD" | "CDF";
    total_price: string;
  };

  const { error: providerError } = await admin
    .from("payment_attempts")
    .update({
      provider: "flexpay",
      provider_payload: {
        initiation_channel: "mobile_money",
        provider: "flexpay",
      },
    })
    .eq("reference", result.reference);
  if (providerError) {
    throw new Error(`Impossible de préparer FlexPay : ${providerError.message}`);
  }

  const provider = await initiateRealFlexPayMobileMoney({
    reference: result.reference,
    phone: input.buyerPhone,
    amount: result.total_price,
    currency: input.currency,
    callbackUrl: `${appUrl()}/payments/webhook`,
  });

  const { error: orderError } = await admin
    .from("payment_attempts")
    .update({
      order_number: provider.orderNumber,
      provider_payload: {
        initiation_channel: "mobile_money",
        provider: "flexpay",
        order_number: provider.orderNumber,
      },
    })
    .eq("reference", result.reference);
  if (orderError) {
    throw new Error(`Impossible d'enregistrer orderNumber : ${orderError.message}`);
  }

  return {
    reference: result.reference,
    ticketId: result.ticket_id,
    ticketCode: result.ticket_code,
    orderNumber: provider.orderNumber,
    providerUrl: provider.url ?? null,
  };
}

export async function initiateSellerRealPayment(input: {
  reference: string;
  ticketId: string;
  ticketCode: string;
  currency: "USD" | "CDF";
  totalPrice: string;
  buyerName: string;
  buyerPhone: string;
}) {
  assertRealFlexPayEnabled();
  const admin = createAdminClient();

  const { error: providerError } = await admin
    .from("payment_attempts")
    .update({ provider: "flexpay" })
    .eq("reference", input.reference);
  if (providerError) {
    throw new Error(`Impossible de préparer FlexPay : ${providerError.message}`);
  }

  const provider = await initiateRealFlexPayMobileMoney({
    reference: input.reference,
    phone: input.buyerPhone,
    amount: input.totalPrice,
    currency: input.currency,
    callbackUrl: `${appUrl()}/payments/webhook`,
  });

  const { error: orderError } = await admin
    .from("payment_attempts")
    .update({
      order_number: provider.orderNumber,
      provider_payload: {
        initiation_channel: "mobile_money",
        provider: "flexpay",
        order_number: provider.orderNumber,
      },
    })
    .eq("reference", input.reference);
  if (orderError) {
    throw new Error(`Impossible d'enregistrer orderNumber : ${orderError.message}`);
  }

  return {
    reference: input.reference,
    ticketId: input.ticketId,
    ticketCode: input.ticketCode,
    orderNumber: provider.orderNumber,
    providerUrl: provider.url ?? null,
  };
}

export async function reconcileRealPaymentByOrderNumber(
  reference: string,
  orderNumber: string,
) {
  assertRealFlexPayEnabled();
  const check = await checkRealFlexPayTransaction(orderNumber);
  const state = mapRealFlexPayCheckStatus(check);
  const admin = createAdminClient();
  const providerReference =
    check.transaction?.orderNumber
    ?? check.transaction?.reference
    ?? null;

  const { data, error } = await admin.rpc("confirm_flexpay_payment", {
    p_reference: reference,
    p_outcome: state,
    p_order_number: orderNumber,
    p_provider_reference: providerReference,
    p_payload: check,
  });
  if (error) {
    throw new Error(`Impossible de rapprocher FlexPay : ${error.message}`);
  }
  return data;
}
