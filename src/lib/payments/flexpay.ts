import "server-only";

import { randomUUID } from "node:crypto";

import { createAdminClient } from "@/lib/supabase/admin";

export type PaymentOutcome = "success" | "failed" | "cancelled";

export type PaymentInitiation = {
  reference: string;
  ticketId: string;
  ticketCode: string;
  amountUsd: number;
  redirectUrl?: string;
  orderNumber?: string;
};

export type PaymentConfirmation = {
  idempotent: boolean;
  status: PaymentOutcome;
  ticketId: string;
  reference: string;
};

function paymentMode() {
  return process.env.PAYMENT_MODE === "live" ? "live" : "mock";
}

function assertMockMode() {
  if (paymentMode() !== "mock") {
    throw new Error(
      "FlexPay live n'est pas configuré. Documentation, URL, clés et signature webhook FlexPay requises.",
    );
  }
}

function flexpayLiveConfig() {
    const paymentUrl = process.env.FLEXPAY_CARD_PAYMENT_URL?.trim();
    const checkBaseUrl = process.env.FLEXPAY_CHECK_BASE_URL?.trim();
    const authorization = process.env.FLEXPAY_AUTHORIZATION?.trim();
    const merchant = process.env.FLEXPAY_MERCHANT?.trim();
    const appUrl = process.env.FLEXPAY_APP_URL?.trim()
      || process.env.NEXT_PUBLIC_APP_URL?.trim();

    const missing = [
      ["FLEXPAY_CARD_PAYMENT_URL", paymentUrl],
      ["FLEXPAY_CHECK_BASE_URL", checkBaseUrl],
      ["FLEXPAY_AUTHORIZATION", authorization],
      ["FLEXPAY_MERCHANT", merchant],
      ["FLEXPAY_APP_URL", appUrl],
    ].filter(([, value]) => !value).map(([name]) => name);

    if (missing.length > 0) {
      throw new Error(
        `Configuration FlexPay live manquante : ${missing.join(", ")}`,
      );
    }

    return {
      paymentUrl: paymentUrl as string,
      checkBaseUrl: (checkBaseUrl as string).replace(/\/$/, ""),
      authorization: /^Bearer\s/i.test(authorization as string)
        ? (authorization as string)
        : `Bearer ${authorization}`,
      merchant: merchant as string,
      appUrl: (appUrl as string).replace(/\/$/, ""),
    };
  }

async function confirmLivePayment(input: {
    reference: string;
    outcome: PaymentOutcome;
    orderNumber?: string;
    providerReference?: string;
    payload?: Record<string, unknown>;
  }) {
    const admin = createAdminClient();
    const { data, error } = await admin.rpc("confirm_flexpay_payment", {
      p_reference: input.reference,
      p_outcome: input.outcome,
      p_order_number: input.orderNumber ?? null,
      p_provider_reference: input.providerReference ?? null,
      p_payload: input.payload ?? {},
    });

    if (error) {
      throw new Error(`Impossible de confirmer le paiement FlexPay : ${error.message}`);
    }

    return data as PaymentConfirmation;
  }

async function initiateLivePayment(input: {
    eventId: string;
    tierId: string;
    buyerName: string;
    buyerPhone: string;
  }): Promise<PaymentInitiation> {
    const config = flexpayLiveConfig();
    const admin = createAdminClient();
    const reference = `AVI-${randomUUID().replaceAll("-", "").toUpperCase()}`;

    const { data: reserved, error: reserveError } =
      await admin.rpc("initiate_flexpay_payment", {
        p_event_id: input.eventId,
        p_tier_id: input.tierId,
        p_buyer_name: input.buyerName,
        p_buyer_phone: input.buyerPhone,
        p_reference: reference,
      });

    if (reserveError) {
      throw new Error(`Impossible de réserver le billet : ${reserveError.message}`);
    }

    const result = reserved as {
      reference: string;
      ticket_id: string;
      ticket_code: string;
      amount_usd: number;
    };

    const callbackUrl = `${config.appUrl}/api/webhooks/flexpay`;
    const approveUrl =
      `${config.appUrl}/api/payments/flexpay/approve` +
      `?reference=${encodeURIComponent(reference)}`;
    const cancelUrl =
      `${config.appUrl}/api/payments/flexpay/cancel` +
      `?reference=${encodeURIComponent(reference)}`;
    const declineUrl =
      `${config.appUrl}/api/payments/flexpay/decline` +
      `?reference=${encodeURIComponent(reference)}`;

    const body = {
      authorization: config.authorization,
      merchant: config.merchant,
      reference,
      amount: String(result.amount_usd),
      currency: process.env.FLEXPAY_CURRENCY?.trim() || "USD",
      description: "Billet Festival Aviator Music au Coeur du Congo",
      callback_url: callbackUrl,
      approve_url: approveUrl,
      cancel_url: cancelUrl,
      decline_url: declineUrl,
    };

    try {
      const response = await fetch(config.paymentUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
        cache: "no-store",
      });

      const payload = await response.json().catch(() => null) as {
        code?: string | number;
        message?: string;
        orderNumber?: string;
        url?: string;
      } | null;

      if (!response.ok || !payload || String(payload.code) !== "0") {
        await confirmLivePayment({
          reference,
          outcome: "failed",
          payload: payload ?? { httpStatus: response.status },
        });
        throw new Error(
          payload?.message ||
          `FlexPay a refusé l'initiation HTTP ${response.status}`,
        );
      }

      if (!payload.orderNumber || !payload.url) {
        await confirmLivePayment({
          reference,
          outcome: "failed",
          payload,
        });
        throw new Error("Réponse FlexPay invalide : orderNumber ou url manquant.");
      }

      await admin
        .from("payment_attempts")
        .update({
          order_number: payload.orderNumber,
          provider_payload: payload,
          updated_at: new Date().toISOString(),
        })
        .eq("reference", reference);

      return {
        reference,
        ticketId: result.ticket_id,
        ticketCode: result.ticket_code,
        amountUsd: Number(result.amount_usd),
        redirectUrl: payload.url,
        orderNumber: payload.orderNumber,
      };
    } catch (error) {
      await confirmLivePayment({
        reference,
        outcome: "failed",
        payload: {
          source: "initiation",
          message:
            error instanceof Error
              ? error.message
              : "FlexPay initiation failed",
        },
      }).catch(() => undefined);

      if (error instanceof Error) {
        throw error;
      }
      throw new Error("Impossible de joindre FlexPay.");
    }
}

export async function initiatePayment(input: {
  eventId: string;
  tierId: string;
  buyerName: string;
  buyerPhone: string;
}): Promise<PaymentInitiation> {
  if (paymentMode() === "live") {
    return initiateLivePayment(input);
  }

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
  if (paymentMode() === "live") {
    const config = flexpayLiveConfig();
    const admin = createAdminClient();

    const { data: attempt, error: attemptError } = await admin
      .from("payment_attempts")
      .select("reference, order_number, status")
      .eq("reference", reference)
      .maybeSingle();

    if (attemptError) {
      throw new Error(
        `Impossible de lire la transaction FlexPay : ${attemptError.message}`,
      );
    }

    if (!attempt) {
      throw new Error("Référence FlexPay introuvable.");
    }

    if (!attempt.order_number) {
      return {
        reference: attempt.reference,
        status: attempt.status,
        order_number: null,
      };
    }

    const response = await fetch(
      `${config.checkBaseUrl}/api/rest/v1/check/${encodeURIComponent(attempt.order_number)}`,
      {
        method: "GET",
        headers: {
          Authorization: config.authorization,
          Accept: "application/json",
        },
        cache: "no-store",
      },
    );

    const payload = await response.json().catch(() => null) as Record<string, unknown> | null;

    if (!response.ok || !payload) {
      throw new Error(
        `Impossible de vérifier la transaction FlexPay HTTP ${response.status}`,
      );
    }

    const code = String(payload.code ?? "");
    if (code !== "0") {
      throw new Error(
        typeof payload.message === "string"
          ? payload.message
          : "Transaction FlexPay introuvable.",
      );
    }

    const transaction = (payload.transaction ?? {}) as {
      status?: string | number;
      reference?: string;
      orderNumber?: string;
      provider_reference?: string;
    };

    return {
      reference: transaction.reference ?? attempt.reference,
      status: String(transaction.status ?? ""),
      order_number: transaction.orderNumber ?? attempt.order_number,
      provider_reference: transaction.provider_reference,
      payload,
    };
  }

  const admin = createAdminClient();
  const { data, error } = await admin
    .from("payment_attempts")
    .select("reference, status, ticket_id, amount_usd")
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
  };

  return {
    idempotent: Boolean(result.idempotent),
    status: result.status,
    ticketId: result.ticket_id,
    reference: result.reference,
  };
}

export async function handleWebhook(payload: {
  reference?: string;
  outcome?: PaymentOutcome;
  code?: string | number;
  orderNumber?: string;
  provider_reference?: string;
}) {
  if (paymentMode() === "live") {
    const reference = payload.reference?.trim();
    if (!reference) {
      throw new Error("Référence FlexPay requise.");
    }

    const verification = await verifyPayment(reference) as {
      reference: string;
      status: string;
      order_number: string | null;
      provider_reference?: string;
      payload?: Record<string, unknown>;
    };

    let outcome: PaymentOutcome;
    if (verification.status === "0") {
      outcome = "success";
    } else if (verification.status === "1") {
      outcome = "failed";
    } else {
      throw new Error("Statut FlexPay encore indéterminé.");
    }

    return confirmLivePayment({
      reference,
      outcome,
      orderNumber: verification.order_number ?? payload.orderNumber,
      providerReference:
        verification.provider_reference ?? payload.provider_reference,
      payload: verification.payload ?? payload,
    });
  }

  if (paymentMode() !== "mock") {
    throw new Error(
      "FlexPay live n'est pas activé. Aucun format de signature ou webhook live n'a été configuré.",
    );
  }

  if (!payload.reference) {
    throw new Error("Référence de paiement requise.");
  }

  if (!payload.outcome) {
    throw new Error("Résultat de paiement requis.");
  }

  if (!["success", "failed", "cancelled"].includes(payload.outcome)) {
    throw new Error("Résultat de paiement invalide.");
  }

  return confirmMockPayment(payload.reference, payload.outcome, true);
}
