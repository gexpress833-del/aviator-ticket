import Link from "next/link";
import { ArrowRight, CircleCheck, CircleX } from "lucide-react";
import { redirect } from "next/navigation";

import { StorefrontFooter, StorefrontHeader } from "@/components/storefront/storefront-header";
import { TicketPurchaseFlow, type TicketOption } from "@/components/storefront/ticket-purchase-flow";
import { formatEventDate } from "@/lib/events/public-events";
import { createClient } from "@/lib/supabase/server";
import { initiatePayment } from "@/lib/payments/mock-payments";
import { initiatePublicRealPayment } from "@/lib/payments/real-payments";
import { getRealFlexPayMode } from "@/lib/payments/flexpay-real";
import { getPaymentMode } from "@/lib/payments/payment-config";
import { formatWalletAmount, parseMoneyToMinorUnits } from "@/lib/wallets/format-money";

export const metadata = {
  title: "Billets | Aviator Music",
  description: "Consultez les tarifs et réservez vos billets pour les événements Aviator Music.",
};

async function purchaseTicket(formData: FormData) {
  "use server";

  const tierId = String(formData.get("tier_id") ?? "");
  const eventId = String(formData.get("event_id") ?? "");
  const currencyValue = String(formData.get("currency") ?? "");
  const currency = currencyValue === "USD" || currencyValue === "CDF" ? currencyValue : null;
  const buyerName = String(formData.get("buyer_name") ?? "").trim();
  const buyerPhone = String(formData.get("buyer_phone") ?? "").trim();

  if (!tierId || !eventId || !currency || !buyerName || !buyerPhone || buyerName.length > 120 || buyerPhone.length > 40) {
    redirect("/billets?error=purchase");
  }

  try {
    if (getRealFlexPayMode() === "sandbox") {
      const payment = await initiatePublicRealPayment({ eventId, tierId, currency, buyerName, buyerPhone });
      if (payment.providerUrl) redirect(payment.providerUrl);
      redirect(`/payments/flexpay/${encodeURIComponent(payment.reference)}`);
    }

    const payment = await initiatePayment({ eventId, tierId, currency, buyerName, buyerPhone });
    redirect(`/payments/mock/${encodeURIComponent(payment.reference)}`);
  } catch (error) {
    // Next.js uses a thrown redirect signal; let it pass through unchanged.
    if (error && typeof error === "object" && "digest" in error) throw error;
    console.error("[payment] Initiation failed", error);
    redirect("/billets?error=purchase");
  }
}

type BilletsPageProps = { searchParams: Promise<{ error?: string }> };

export default async function BilletsPage({ searchParams }: BilletsPageProps) {
  const { error } = await searchParams;
  const supabase = await createClient();
  const paymentMode = getPaymentMode();
  const checkoutEnabled = (process.env.NODE_ENV !== "production" && paymentMode === "mock") || getRealFlexPayMode() === "sandbox";

  const { data: event } = await supabase
    .from("events")
    .select("id, name, location, starts_at")
    .eq("status", "published")
    .order("starts_at", { ascending: true, nullsFirst: false })
    .limit(1)
    .maybeSingle();
  const { data: rows } = event
    ? await supabase
        .from("public_ticket_tier_availability")
        .select("id, name, price_usd, price_cdf, is_available")
        .eq("event_id", event.id)
        .order("name")
    : { data: [] };

  const publicRows = (rows ?? []).filter(
    (tier) => !tier.name.trim().toUpperCase().startsWith("TEST-"),
  );
  const tiers: TicketOption[] = publicRows.map((tier) => ({
    id: tier.id,
    name: tier.name,
    priceUsd: String(tier.price_usd),
    priceCdf: String(tier.price_cdf),
    available: Boolean(tier.is_available),
  }));
  const availableTiers = tiers.filter((tier) => tier.available);
  const startsAtLabel = formatEventDate(event?.starts_at, { includeTime: true });

  return (
    <main className="min-h-screen bg-[#f7f5f0] text-zinc-950">
      <StorefrontHeader active="/billets" />
      <section className="bg-[#11110f] px-4 py-14 text-white sm:px-6 sm:py-16 lg:px-8">
        <div className="mx-auto max-w-7xl">
          <p className="text-xs font-black uppercase tracking-[0.22em] text-amber-300">La billetterie officielle</p>
          <h1 className="mt-4 max-w-3xl text-4xl font-black leading-tight tracking-[-0.045em] sm:text-5xl">Choisis ta place pour le prochain événement.</h1>
          {event ? <p className="mt-4 text-zinc-300">{event.name}{event.location ? ` · ${event.location}` : ""}{startsAtLabel ? ` · ${startsAtLabel}` : ""}</p> : null}
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8 lg:py-14">
        {!event ? (
          <div className="rounded-[1.75rem] border border-zinc-200 bg-white p-7 text-zinc-700">
            Aucun événement n’est actuellement publié. Les réservations ouvriront dès l’annonce du prochain événement.
          </div>
        ) : (
          <div className="grid items-start gap-8 lg:grid-cols-[0.9fr_1.1fr] lg:gap-10">
            <div className="space-y-4">
              <div className="flex items-end justify-between gap-3">
                <div><p className="text-xs font-black uppercase tracking-[0.18em] text-red-700">Choix des catégories</p><h2 className="mt-2 text-2xl font-black">Billets & tarifs</h2></div>
                <Link href="/disponibilite" className="inline-flex items-center gap-1 text-xs font-bold text-red-700 hover:text-red-900">Vérifier un billet <ArrowRight aria-hidden="true" className="size-3.5" /></Link>
              </div>
              {tiers.length ? tiers.map((tier) => {
                const available = tier.available;
                const priceUsd = parseMoneyToMinorUnits(tier.priceUsd);
                const priceCdf = parseMoneyToMinorUnits(tier.priceCdf);
                return (
                  <article key={tier.id} className="rounded-[1.5rem] border border-zinc-200 bg-white p-5 shadow-sm">
                    <div className="flex items-start justify-between gap-4">
                      <div><h3 className="text-lg font-bold">{tier.name}</h3><p className="mt-1 text-xs text-zinc-500">{available ? "Réservation ouverte" : "Réservation indisponible"}</p></div>
                      <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold ${available ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-800"}`}>
                        {available ? <CircleCheck aria-hidden="true" className="size-3.5" /> : <CircleX aria-hidden="true" className="size-3.5" />}
                        {available ? "Disponible" : "Complet"}
                      </span>
                    </div>
                    <div className="mt-4 flex flex-wrap gap-x-5 gap-y-1 text-sm font-bold text-zinc-700">
                      {priceUsd > BigInt(0) ? <span>{formatWalletAmount(tier.priceUsd, "USD")}</span> : null}
                      {priceCdf > BigInt(0) ? <span>{formatWalletAmount(tier.priceCdf, "CDF")}</span> : null}
                      {priceUsd <= BigInt(0) && priceCdf <= BigInt(0) ? <span className="text-zinc-500">Tarif à confirmer</span> : null}
                    </div>
                  </article>
                );
              }) : <p className="rounded-2xl border border-zinc-200 bg-white p-5 text-sm text-zinc-600">Les catégories de billets seront publiées prochainement.</p>}
              <p className="rounded-2xl bg-amber-50 p-4 text-xs leading-5 text-amber-950">Le stock est partagé entre la vente en ligne et les allocations vendeurs. La place est réservée après validation de la demande.</p>
            </div>

            <div>
              {!checkoutEnabled ? (
                <div className="rounded-[2rem] border border-amber-200 bg-amber-50 p-6 text-amber-950 sm:p-8">Le paiement en ligne est temporairement indisponible. Réessaie plus tard ou contacte Aviator Music.</div>
              ) : availableTiers.length ? (
                <TicketPurchaseFlow eventId={event.id} tiers={availableTiers} error={error === "purchase"} action={purchaseTicket} />
              ) : (
                <div className="rounded-[2rem] border border-zinc-200 bg-white p-6 text-zinc-600 sm:p-8">Aucune catégorie n’est actuellement ouverte à la réservation. Si tu as déjà un billet, vérifie son authenticité sur la page dédiée.</div>
              )}
            </div>
          </div>
        )}
      </section>
      <StorefrontFooter />
    </main>
  );
}
