export type PaymentMode =
  | "mock"
  | "flexpay_sandbox"
  | "flexpay_live";

export const allowedPaymentModes: readonly PaymentMode[] = [
  "mock",
  "flexpay_sandbox",
  "flexpay_live",
];

export function resolvePaymentMode(
  rawValue: string | undefined,
  nodeEnv: string | undefined,
) {
  const raw = rawValue?.trim().toLowerCase();
  if (!raw) {
    throw new Error("PAYMENT_MODE est obligatoire côté serveur.");
  }
  if (!allowedPaymentModes.includes(raw as PaymentMode)) {
    throw new Error(
      `PAYMENT_MODE invalide : "${raw}". Valeurs autorisées : ${allowedPaymentModes.join(", ")}.`,
    );
  }
  if (nodeEnv === "production" && raw === "mock") {
    throw new Error("PAYMENT_MODE=mock est interdit lorsque NODE_ENV=production.");
  }

  return raw as PaymentMode;
}

export function assertMockPaymentMode(
  rawValue: string | undefined,
  nodeEnv: string | undefined,
) {
  const mode = resolvePaymentMode(rawValue, nodeEnv);
  if (mode !== "mock") {
    throw new Error(
      "Le simulateur n'est disponible que lorsque PAYMENT_MODE=mock.",
    );
  }
  return mode;
}
