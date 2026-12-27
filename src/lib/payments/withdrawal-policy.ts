export function validateWithdrawalBounds(
  amount: number,
  minAmount: number,
  maxAmount: number | null,
) {
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error("Montant de retrait invalide.");
  }
  if (amount < minAmount) {
    throw new Error("Montant inférieur au minimum du moyen.");
  }
  if (maxAmount != null && amount > maxAmount) {
    throw new Error("Montant supérieur au maximum du moyen.");
  }
  return amount;
}
