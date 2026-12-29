import "server-only";

import { assertNoRealPaymentIntegration } from "@/lib/payments/payment-config";
import {
  flexPayDocumentationChecklist,
  type FlexPayProviderAdapter,
} from "@/lib/payments/flexpay-contract";
export {
  checkRealFlexPayTransaction,
  initiateRealFlexPayCard,
  initiateRealFlexPayMobileMoney,
  mapRealFlexPayCheckStatus,
  getRealFlexPayMode,
  assertRealFlexPayEnabled,
} from "@/lib/payments/flexpay-real";

export const flexPayAdapterPreparation: Pick<
  FlexPayProviderAdapter,
  "initiate" | "query" | "verifyWebhook"
> = {
  initiate: async () => {
    throw new Error("FlexPay initiate adapter: official documentation required.");
  },
  query: async () => {
    throw new Error("FlexPay query adapter: official documentation required.");
  },
  verifyWebhook: async () => "unsupported",
};

export function getFlexPayIntegrationChecklist() {
  return flexPayDocumentationChecklist();
}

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
