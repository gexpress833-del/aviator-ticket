export type WalletCurrency = "USD" | "CDF";

export function isWalletCurrency(value: string): value is WalletCurrency {
  return value === "USD" || value === "CDF";
}

export function parseMoneyToMinorUnits(amount: string | number) {
  const match = /^(\d{1,16})(?:\.(\d{1,2}))?$/.exec(String(amount).trim());
  if (!match) {
    throw new Error("Montant invalide : deux décimales au maximum sont permises.");
  }

  const [, integerPart, fraction = ""] = match;
  return BigInt(integerPart) * BigInt(100)
    + BigInt(fraction.padEnd(2, "0"));
}

export function moneyFromMinorUnits(amount: bigint) {
  if (amount < BigInt(0)) {
    throw new Error("Un montant ne peut pas être négatif.");
  }

  const integerPart = amount / BigInt(100);
  const fraction = String(amount % BigInt(100)).padStart(2, "0");
  return `${integerPart}.${fraction}`;
}

export function addMoneyAmounts(
  first: string | number,
  second: string | number,
) {
  return moneyFromMinorUnits(
    parseMoneyToMinorUnits(first) + parseMoneyToMinorUnits(second),
  );
}

export function calculateSellerCommissionAmount(input: {
  markup: string | number;
  type: "percent" | "fixed";
  ratePct: string | number;
  fixedAmount: string | number;
}) {
  const markupMinor = parseMoneyToMinorUnits(input.markup);
  if (input.type === "fixed") {
    const fixedMinor = parseMoneyToMinorUnits(input.fixedAmount);
    if (fixedMinor > markupMinor) {
      throw new Error("La commission fixe ne peut pas dépasser la majoration.");
    }
    return moneyFromMinorUnits(fixedMinor);
  }

  const rateHundredths = parseMoneyToMinorUnits(input.ratePct);
  if (rateHundredths > BigInt(10000)) {
    throw new Error("Le taux de commission doit être compris entre 0 et 100 %.");
  }

  const commissionMinor =
    (markupMinor * rateHundredths + BigInt(5000)) / BigInt(10000);
  return moneyFromMinorUnits(commissionMinor);
}

export function formatMinorUnits(
  amount: bigint,
  currency: WalletCurrency,
) {
  const sign = amount < BigInt(0) ? "-" : "";
  const absolute = amount < BigInt(0) ? -amount : amount;
  const integerPart = absolute / BigInt(100);
  const fraction = String(absolute % BigInt(100)).padStart(2, "0");
  const groupedInteger = new Intl.NumberFormat("fr-FR").format(integerPart);

  return `${sign}${groupedInteger},${fraction} ${currency}`;
}

export function formatWalletAmount(
  amount: string | number,
  currency: WalletCurrency,
) {
  return formatMinorUnits(parseMoneyToMinorUnits(amount), currency);
}
