export type RealFlexPayMode = "disabled" | "sandbox";

export type RealFlexPayInitiationInput = {
  reference: string;
  amount: string;
  currency: "USD" | "CDF";
  description: string;
  approveUrl: string;
  cancelUrl: string;
  declineUrl: string;
  callbackUrl: string;
};

export type RealFlexPayMobileMoneyInitiationInput = {
  reference: string;
  phone: string;
  amount: string;
  currency: "USD" | "CDF";
  callbackUrl: string;
};

export type RealFlexPayInitiationResult = {
  orderNumber: string;
  url: string;
};

export type RealFlexPayCheckResult = {
  code: string;
  message: string;
  transaction?: {
    reference?: string;
    orderNumber?: string;
    amount?: string;
    amountCustomer?: string;
    currency?: string;
    status?: string;
  } | null;
};

function requiredEnv(name: string) {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`${name} est requis pour l'intégration FlexPay.`);
  }
  return value;
}

function bearerAuthorization(value: string) {
  return value.startsWith("Bearer ")
    ? value
    : `Bearer ${value}`;
}

function paymentEndpoint() {
  const cardEndpoint = process.env.FLEXPAY_CARD_PAYMENT_URL?.trim();
  if (cardEndpoint) return cardEndpoint;

  const baseUrl = process.env.FLEXPAY_BASE_URL?.trim();
  return baseUrl
    ? `${baseUrl.replace(/\/$/, "")}/api/rest/v1/paymentService`
    : "";
}

function checkBaseUrl() {
  return (
    process.env.FLEXPAY_CHECK_BASE_URL?.trim()
    || process.env.FLEXPAY_BASE_URL?.trim()
  );
}

export function getRealFlexPayMode(): RealFlexPayMode {
  if (process.env.FLEXPAY_REAL_ENABLED?.trim().toLowerCase() !== "true") {
    return "disabled";
  }
  return "sandbox";
}

export function assertRealFlexPayEnabled() {
  if (getRealFlexPayMode() === "disabled") {
    throw new Error(
      "FlexPay réel reste désactivé. Configurez FLEXPAY_REAL_ENABLED=true uniquement après validation sandbox.",
    );
  }
}

export async function initiateRealFlexPayCard(
  input: RealFlexPayInitiationInput,
) {
  assertRealFlexPayEnabled();
  const endpoint = paymentEndpoint();
  if (!endpoint) {
    throw new Error(
      "FLEXPAY_CARD_PAYMENT_URL ou FLEXPAY_BASE_URL est requis.",
    );
  }

  const authorization = bearerAuthorization(
    requiredEnv("FLEXPAY_AUTHORIZATION"),
  );
  const merchant = requiredEnv("FLEXPAY_MERCHANT");
  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({
      authorization,
      merchant,
      reference: input.reference,
      amount: input.amount,
      currency: input.currency,
      description: input.description,
      callback_url: input.callbackUrl,
      approve_url: input.approveUrl,
      cancel_url: input.cancelUrl,
      decline_url: input.declineUrl,
    }),
    cache: "no-store",
  });

  const payload = await response.json() as {
    code?: string | number;
    message?: string;
    orderNumber?: string;
    url?: string;
  };

  if (!response.ok || String(payload.code ?? "") !== "0") {
    throw new Error(
      `FlexPay initiation échouée : ${payload.message ?? response.status}`,
    );
  }
  if (!payload.orderNumber || !payload.url) {
    throw new Error(
      "Réponse FlexPay initiation incomplète : orderNumber/url requis.",
    );
  }

  return {
    orderNumber: payload.orderNumber,
    url: payload.url,
  } satisfies RealFlexPayInitiationResult;
}

export async function initiateRealFlexPayMobileMoney(
  input: RealFlexPayMobileMoneyInitiationInput,
) {
  assertRealFlexPayEnabled();
  const endpoint = paymentEndpoint();
  if (!endpoint) {
    throw new Error(
      "FLEXPAY_CARD_PAYMENT_URL ou FLEXPAY_BASE_URL est requis.",
    );
  }

  const authorization = bearerAuthorization(
    requiredEnv("FLEXPAY_AUTHORIZATION"),
  );
  const merchant = requiredEnv("FLEXPAY_MERCHANT");
  const phone = input.phone.trim();
  if (!phone) {
    throw new Error("Numéro Mobile Money requis.");
  }

  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      Authorization: authorization,
    },
    body: JSON.stringify({
      merchant,
      type: "1",
      reference: input.reference,
      phone,
      amount: input.amount,
      currency: input.currency,
      callbackUrl: input.callbackUrl,
    }),
    cache: "no-store",
  });

  const payload = await response.json() as {
    code?: string | number;
    message?: string;
    orderNumber?: string;
    url?: string;
  };

  if (!response.ok || String(payload.code ?? "") !== "0") {
    throw new Error(
      `FlexPay Mobile Money initiation échouée : ${payload.message ?? response.status}`,
    );
  }
  if (!payload.orderNumber) {
    throw new Error(
      "Réponse FlexPay Mobile Money incomplète : orderNumber requis.",
    );
  }

  return {
    orderNumber: payload.orderNumber,
    url: payload.url,
  };
}

export async function checkRealFlexPayTransaction(orderNumber: string) {
  assertRealFlexPayEnabled();
  if (!orderNumber.trim()) {
    throw new Error("orderNumber FlexPay requis.");
  }

  const baseUrl = checkBaseUrl();
  if (!baseUrl) {
    throw new Error(
      "FLEXPAY_CHECK_BASE_URL ou FLEXPAY_BASE_URL est requis.",
    );
  }

  const authorization = bearerAuthorization(
    requiredEnv("FLEXPAY_AUTHORIZATION"),
  );
  const response = await fetch(
    `${baseUrl.replace(/\/$/, "")}/api/rest/v1/check/${encodeURIComponent(orderNumber)}`,
    {
      method: "GET",
      headers: {
        Authorization: authorization,
        Accept: "application/json",
      },
      cache: "no-store",
    },
  );

  const payload = await response.json() as RealFlexPayCheckResult;
  if (!response.ok) {
    throw new Error(`FlexPay check échoué : ${payload.message ?? response.status}`);
  }
  return payload;
}

export function mapRealFlexPayCheckStatus(payload: RealFlexPayCheckResult) {
  if (String(payload.code ?? "") !== "0" || !payload.transaction) {
    return "pending";
  }

  if (String(payload.transaction.status ?? "") === "0") {
    return "success";
  }
  if (String(payload.transaction.status ?? "") === "1") {
    return "failed";
  }
  return "pending";
}
