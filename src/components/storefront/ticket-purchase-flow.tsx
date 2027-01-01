"use client";

import { useState } from "react";
import { ArrowLeft, ArrowRight, Check, CreditCard, Ticket, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  formatWalletAmount,
  parseMoneyToMinorUnits,
  type WalletCurrency,
} from "@/lib/wallets/format-money";

export type TicketOption = {
  id: string;
  name: string;
  priceUsd: string;
  priceCdf: string;
  available: boolean;
};

type TicketPurchaseFlowProps = {
  eventId: string;
  tiers: TicketOption[];
  error: boolean;
  action: (formData: FormData) => void | Promise<void>;
};

const steps = [
  { name: "Billet", icon: Ticket },
  { name: "Coordonnées", icon: UserRound },
  { name: "Récapitulatif", icon: CreditCard },
];

export function TicketPurchaseFlow({
  eventId,
  tiers,
  error,
  action,
}: TicketPurchaseFlowProps) {
  const currencyOptions = (["USD", "CDF"] as const).filter((option) =>
    tiers.some(
      (tier) =>
        parseMoneyToMinorUnits(option === "USD" ? tier.priceUsd : tier.priceCdf) >
        BigInt(0),
    ),
  );
  const initialCurrency: WalletCurrency = currencyOptions.includes("USD")
    ? "USD"
    : currencyOptions.includes("CDF")
      ? "CDF"
      : "USD";
  const [step, setStep] = useState(0);
  const [selectedTierId, setSelectedTierId] = useState(() => {
    const firstPricedTier = tiers.find(
      (tier) =>
        parseMoneyToMinorUnits(
          initialCurrency === "USD" ? tier.priceUsd : tier.priceCdf,
        ) > BigInt(0),
    );
    return (firstPricedTier ?? tiers[0])?.id ?? "";
  });
  const [currency, setCurrency] = useState<WalletCurrency>(initialCurrency);
  const [buyerName, setBuyerName] = useState("");
  const [buyerPhone, setBuyerPhone] = useState("");
  const [formError, setFormError] = useState("");
  const selectedTier = tiers.find((tier) => tier.id === selectedTierId);
  const selectedPrice = selectedTier
    ? currency === "USD"
      ? selectedTier.priceUsd
      : selectedTier.priceCdf
    : "0.00";
  const progress = ((step + 1) / steps.length) * 100;

  function continueToNextStep() {
    setFormError("");

    if (
      step === 0
      && (
        !selectedTier
        || parseMoneyToMinorUnits(selectedPrice) <= BigInt(0)
      )
    ) {
      setFormError("Choisis une catégorie tarifée dans la devise sélectionnée.");
      return;
    }

    if (step === 1) {
      const trimmedName = buyerName.trim();
      const trimmedPhone = buyerPhone.trim();

      if (!trimmedName || !trimmedPhone) {
        setFormError("Renseigne ton nom et ton numéro de téléphone.");
        return;
      }

      setBuyerName(trimmedName);
      setBuyerPhone(trimmedPhone);
    }

    setStep((currentStep) => Math.min(currentStep + 1, steps.length - 1));
  }

  function goBack() {
    setFormError("");
    setStep((currentStep) => Math.max(currentStep - 1, 0));
  }

  return (
    <div className="rounded-[2rem] border border-zinc-200 bg-white p-5 text-zinc-950 shadow-[0_24px_80px_rgba(0,0,0,0.18)] sm:p-8">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-red-700">
            Réservation
          </p>
          <h3 className="mt-2 text-2xl font-black tracking-tight">
            Réserve ton billet
          </h3>
        </div>
        <span className="rounded-full bg-zinc-100 px-3 py-1.5 text-xs font-bold text-zinc-600">
          Étape {step + 1} / {steps.length}
        </span>
      </div>

      <div
        className="mt-6 h-2 overflow-hidden rounded-full bg-zinc-100"
        role="progressbar"
        aria-label="Progression de la réservation"
        aria-valuemin={1}
        aria-valuemax={steps.length}
        aria-valuenow={step + 1}
        aria-valuetext={`Étape ${step + 1} sur ${steps.length} : ${steps[step].name}`}
      >
        <div
          className="h-full rounded-full bg-gradient-to-r from-red-600 to-amber-400 transition-[width] duration-500"
          style={{ width: `${progress}%` }}
        />
      </div>

      <ol className="mt-5 grid grid-cols-3 gap-2">
        {steps.map(({ name, icon: Icon }, index) => {
          const isComplete = index < step;
          const isCurrent = index === step;

          return (
            <li
              key={name}
              aria-current={isCurrent ? "step" : undefined}
              className={`flex min-w-0 items-center gap-2 text-xs font-semibold ${
                isCurrent
                  ? "text-zinc-950"
                  : isComplete
                    ? "text-emerald-700"
                    : "text-zinc-400"
              }`}
            >
              <span
                className={`flex size-7 shrink-0 items-center justify-center rounded-full ${
                  isCurrent
                    ? "bg-zinc-950 text-white"
                    : isComplete
                      ? "bg-emerald-100 text-emerald-700"
                      : "bg-zinc-100"
                }`}
              >
                {isComplete ? (
                  <Check aria-hidden="true" className="size-3.5" />
                ) : (
                  <Icon aria-hidden="true" className="size-3.5" />
                )}
              </span>
              <span className="truncate">{name}</span>
            </li>
          );
        })}
      </ol>

      {error ? (
        <p
          className="mt-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
          role="alert"
        >
          La réservation n&apos;a pas pu être lancée. Vérifie tes informations
          puis réessaie.
        </p>
      ) : null}

      <form action={action} className="mt-7">
        <input type="hidden" name="event_id" value={eventId} />
        <input type="hidden" name="tier_id" value={selectedTierId} />
        <input type="hidden" name="currency" value={currency} />
        <input type="hidden" name="buyer_name" value={buyerName} />
        <input type="hidden" name="buyer_phone" value={buyerPhone} />

        {step === 0 ? (
          <div className="grid gap-4">
            <div className="grid gap-2">
              <Label htmlFor="currency" className="font-semibold">
                Devise
              </Label>
              <select
                id="currency"
                value={currency}
                onChange={(event) => {
                  if (event.target.value === "USD" || event.target.value === "CDF") {
                    const nextCurrency = event.target.value;
                    setCurrency(nextCurrency);
                    const currentTierPriced =
                      selectedTier &&
                      parseMoneyToMinorUnits(
                        nextCurrency === "USD"
                          ? selectedTier.priceUsd
                          : selectedTier.priceCdf,
                      ) > BigInt(0);
                    if (!currentTierPriced) {
                      const firstPricedTier = tiers.find(
                        (tier) =>
                          parseMoneyToMinorUnits(
                            nextCurrency === "USD"
                              ? tier.priceUsd
                              : tier.priceCdf,
                          ) > BigInt(0),
                      );
                      setSelectedTierId(firstPricedTier?.id ?? "");
                    }
                  }
                }}
                className="h-12 w-full rounded-xl border border-zinc-200 bg-white px-4 text-sm outline-none transition focus:border-red-500 focus:ring-2 focus:ring-red-500/15"
              >
                {currencyOptions.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="tier_id" className="font-semibold">
                Catégorie de billet
              </Label>
              <select
                id="tier_id"
                value={selectedTierId}
                onChange={(event) => setSelectedTierId(event.target.value)}
                className="h-12 w-full rounded-xl border border-zinc-200 bg-white px-4 text-sm outline-none transition focus:border-red-500 focus:ring-2 focus:ring-red-500/15"
              >
                {tiers.map((tier) => {
                  const price = currency === "USD" ? tier.priceUsd : tier.priceCdf;
                  const priced = parseMoneyToMinorUnits(price) > BigInt(0);
                  return (
                    <option
                      key={tier.id}
                      value={tier.id}
                      disabled={!priced}
                    >
                      {tier.name} ·{" "}
                      {priced ? formatWalletAmount(price, currency) : "non tarifé"} ·{" "}
                      Réservation disponible
                    </option>
                  );
                })}
              </select>
            </div>
          </div>
        ) : null}

        {step === 1 ? (
          <div className="grid gap-5">
            <div className="grid gap-2">
              <Label htmlFor="buyer_name" className="font-semibold">
                Nom complet
              </Label>
              <Input
                id="buyer_name"
                autoComplete="name"
                maxLength={120}
                value={buyerName}
                onChange={(event) => setBuyerName(event.target.value)}
                placeholder="Ex. Marie Kabeya"
                className="h-12 rounded-xl border-zinc-200 bg-white px-4"
                required
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="buyer_phone" className="font-semibold">
                Numéro Mobile Money
              </Label>
              <Input
                id="buyer_phone"
                type="tel"
                autoComplete="tel"
                maxLength={40}
                value={buyerPhone}
                onChange={(event) => setBuyerPhone(event.target.value)}
                placeholder="Ex. +243 ..."
                className="h-12 rounded-xl border-zinc-200 bg-white px-4"
                required
              />
            </div>
          </div>
        ) : null}

        {step === 2 ? (
          <div className="rounded-2xl bg-[#f7f5f0] p-5">
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-zinc-500">
              Vérifie ta réservation
            </p>
            <dl className="mt-4 divide-y divide-zinc-200">
              <div className="flex justify-between gap-4 py-3">
                <dt className="text-sm text-zinc-500">Billet</dt>
                <dd className="text-right text-sm font-semibold">
                  {selectedTier?.name}
                </dd>
              </div>
              <div className="flex justify-between gap-4 py-3">
                <dt className="text-sm text-zinc-500">Nom</dt>
                <dd className="text-right text-sm font-semibold">
                  {buyerName}
                </dd>
              </div>
              <div className="flex justify-between gap-4 py-3">
                <dt className="text-sm text-zinc-500">Téléphone</dt>
                <dd className="text-right text-sm font-semibold">
                  {buyerPhone}
                </dd>
              </div>
              <div className="flex justify-between gap-4 py-3">
                <dt className="text-sm font-bold">Total</dt>
                <dd className="text-right font-black">
                  {selectedTier
                    ? formatWalletAmount(selectedPrice, currency)
                    : "—"}
                </dd>
              </div>
            </dl>
            <p className="mt-3 text-xs leading-5 text-zinc-500">
              Tu seras redirigé vers l’étape de paiement sécurisée. Ton billet
              numérique et son QR code seront disponibles après confirmation.
            </p>
          </div>
        ) : null}

        {formError ? (
          <p className="mt-4 text-sm text-red-700" role="alert">
            {formError}
          </p>
        ) : null}

        <div className="mt-7 flex flex-col-reverse gap-3 sm:flex-row sm:justify-between">
          {step > 0 ? (
            <Button
              type="button"
              variant="outline"
              onClick={goBack}
              className="h-12 rounded-full border-zinc-300 px-5"
            >
              <ArrowLeft aria-hidden="true" className="size-4" />
              Retour
            </Button>
          ) : (
            <span />
          )}
          {step < steps.length - 1 ? (
            <Button
              type="button"
              onClick={continueToNextStep}
              className="h-12 rounded-full bg-zinc-950 px-6 text-white hover:bg-zinc-800"
            >
              Continuer
              <ArrowRight aria-hidden="true" className="size-4" />
            </Button>
          ) : (
            <Button
              type="submit"
              className="h-12 rounded-full bg-red-700 px-6 text-white hover:bg-red-800"
            >
              Continuer vers le paiement
              <ArrowRight aria-hidden="true" className="size-4" />
            </Button>
          )}
        </div>
      </form>
    </div>
  );
}
