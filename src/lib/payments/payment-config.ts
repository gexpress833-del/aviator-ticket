import "server-only";

import {
  assertMockPaymentMode,
  resolvePaymentMode,
  type PaymentMode,
} from "@/lib/payments/payment-mode-policy";

export type { PaymentMode } from "@/lib/payments/payment-mode-policy";

export function getPaymentMode(): PaymentMode {
  return resolvePaymentMode(process.env.PAYMENT_MODE, process.env.NODE_ENV);
}

export function assertMockPaymentsAvailable() {
  return assertMockPaymentMode(
    process.env.PAYMENT_MODE,
    process.env.NODE_ENV,
  );
}

export function assertNoRealPaymentIntegration() {
  const mode = resolvePaymentMode(
    process.env.PAYMENT_MODE,
    process.env.NODE_ENV,
  );
  if (process.env.FLEXPAY_REAL_ENABLED?.trim().toLowerCase() === "true") {
    return mode;
  }
  if (mode === "flexpay_sandbox" || mode === "flexpay_live") {
    throw new Error(
      "FlexPay reste bloqué jusqu'à l'intégration validée de sa documentation officielle.",
    );
  }
}
