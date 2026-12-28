import "server-only";

export type FlexPayCurrency = "USD" | "CDF";

export type FlexPayInitiation = {
  orderReference: string;
  amount: string;
  currency: FlexPayCurrency;
  customerName: string;
  customerPhone: string;
};

export type FlexPayStatus =
  | "pending"
  | "success"
  | "failed"
  | "expired"
  | "cancelled";

export type FlexPayWebhookVerification =
  | "verified"
  | "unverified"
  | "unsupported";

export interface FlexPayProviderAdapter {
  initiate(input: FlexPayInitiation): Promise<never>;
  query(transactionReference: string): Promise<never>;
  verifyWebhook(
    headers: Headers,
    rawBody: string,
  ): Promise<FlexPayWebhookVerification>;
}

export function flexPayDocumentationChecklist() {
  return [
    "official initiation endpoint and HTTP method",
    "official request/response schemas",
    "official status mapping",
    "transaction and order reference fields",
    "official signature/token verification mechanism",
    "official webhook callback URL and replay policy",
    "sandbox credentials and test merchant",
  ] as const;
}
