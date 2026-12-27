import "server-only";

import { assertNoRealPaymentIntegration } from "@/lib/payments/payment-config";

export function initiateFlexPayPayment(): never {
  assertNoRealPaymentIntegration();
  throw new Error(
    "Le fournisseur FlexPay n'est pas intégré. Aucun endpoint réel n'est appelé.",
  );
}

export function queryFlexPayPayment(): never {
  assertNoRealPaymentIntegration();
  throw new Error(
    "La consultation FlexPay n'est pas intégrée.",
  );
}

export function handleFlexPayWebhook(): never {
  assertNoRealPaymentIntegration();
  throw new Error(
    "Le webhook FlexPay n'est pas intégré.",
  );
}
