"use client";

import { useMemo, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type Method = {
  id: string;
  currency: "USD" | "CDF";
  label: string;
  provider_code: string;
  instructions: string | null;
  min_amount: string | number;
  max_amount: string | number | null;
};

export function SellerWithdrawalForm({
  methods,
  action,
}: {
  methods: Method[];
  action: (formData: FormData) => void | Promise<void>;
}) {
  const [currency, setCurrency] = useState<"USD" | "CDF">("USD");
  const [methodId, setMethodId] = useState("");
  const [amount, setAmount] = useState("");

  const availableMethods = useMemo(
    () => methods.filter((method) => method.currency === currency),
    [methods, currency],
  );
  const selectedMethod = availableMethods.find(
    (method) => method.id === methodId,
  );
  const minimum = Number(selectedMethod?.min_amount ?? 0);
  const maximum =
    selectedMethod?.max_amount == null
      ? null
      : Number(selectedMethod.max_amount);
  const amountNumber = Number(amount);
  const amountInvalid =
    amount !== ""
    && (
      !Number.isFinite(amountNumber)
      || amountNumber < minimum
      || (maximum != null && amountNumber > maximum)
    );

  function changeCurrency(next: "USD" | "CDF") {
    setCurrency(next);
    setMethodId("");
  }

  return (
    <form action={action} className="grid gap-4 md:grid-cols-2">
      <div className="grid gap-2">
        <Label htmlFor="withdraw-currency">Portefeuille</Label>
        <select
          id="withdraw-currency"
          name="currency"
          className="h-11 rounded-xl border px-3 text-sm"
          value={currency}
          onChange={(event) =>
            changeCurrency(event.target.value === "CDF" ? "CDF" : "USD")
          }
          required
        >
          <option value="USD">USD</option>
          <option value="CDF">CDF</option>
        </select>
      </div>
      <div className="grid gap-2">
        <Label htmlFor="withdraw-method">Moyen de retrait</Label>
        <select
          id="withdraw-method"
          name="payout_method_id"
          className="h-11 rounded-xl border px-3 text-sm"
          value={methodId}
          onChange={(event) => setMethodId(event.target.value)}
          required
        >
          <option value="" disabled>Sélectionner</option>
          {availableMethods.map((method) => (
            <option key={method.id} value={method.id}>
              {method.label} ({method.provider_code})
            </option>
          ))}
        </select>
      </div>

      {selectedMethod ? (
        <p className="rounded-xl bg-zinc-50 p-3 text-sm md:col-span-2">
          Limites : minimum {minimum.toFixed(2)} {currency}
          {maximum == null
            ? " · aucun maximum"
            : ` · maximum ${maximum.toFixed(2)} ${currency}`}
          {selectedMethod.instructions
            ? ` · ${selectedMethod.instructions}`
            : ""}
        </p>
      ) : null}

      <div className="grid gap-2">
        <Label htmlFor="withdraw-amount">Montant</Label>
        <Input
          id="withdraw-amount"
          name="amount"
          type="number"
          min={selectedMethod ? minimum : undefined}
          max={selectedMethod && maximum != null ? maximum : undefined}
          step="0.01"
          value={amount}
          onChange={(event) => setAmount(event.target.value)}
          required
        />
        {amountInvalid ? (
          <p className="text-sm text-red-700">
            Montant hors des limites du moyen choisi.
          </p>
        ) : null}
      </div>
      <div className="grid gap-2">
        <Label htmlFor="withdraw-recipient-name">Nom du bénéficiaire</Label>
        <Input
          id="withdraw-recipient-name"
          name="recipient_name"
          maxLength={120}
          required
        />
      </div>
      <div className="grid gap-2 md:col-span-2">
        <Label htmlFor="withdraw-recipient-account">
          Compte / téléphone de réception
        </Label>
        <Input
          id="withdraw-recipient-account"
          name="recipient_account"
          maxLength={240}
          required
        />
      </div>
      <div className="md:col-span-2">
        <Button type="submit" disabled={!selectedMethod || amountInvalid}>
          Soumettre la demande
        </Button>
      </div>
    </form>
  );
}
