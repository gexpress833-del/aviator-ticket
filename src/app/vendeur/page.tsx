import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { requireRole } from "@/lib/auth/guards";
import { initiateSellerPayment, submitSellerWithdrawal } from "./actions";
import {
  SellerPaymentActivity,
  type SellerPaymentAttempt,
} from "@/components/seller/seller-payment-activity";
import { SellerWithdrawalForm } from "@/components/seller/seller-withdrawal-form";
import { getPaymentMode } from "@/lib/payments/payment-config";
import {
  addMoneyAmounts,
  calculateSellerCommissionAmount,
  formatWalletAmount,
  isWalletCurrency,
} from "@/lib/wallets/format-money";

export const instant = false;

type SellerPageProps = {
  searchParams: Promise<{ error?: string }>;
};

export default async function SellerPage({ searchParams }: SellerPageProps) {
  const { profile, supabase } = await requireRole(["vendeur", "admin"]);
  const { error: pageError } = await searchParams;
  const configuredPaymentMode = getPaymentMode();
  const mockPaymentsEnabled =
    process.env.NODE_ENV !== "production"
    && configuredPaymentMode === "mock";
  const { data: inventory, error } = await supabase
    .from("seller_allocation_inventory")
    .select("*")
    .eq("seller_id", profile.id)
    .order("event_name")
    .order("tier_name");

  if (error) {
    throw new Error(`Impossible de charger le stock vendeur : ${error.message}`);
  }

  const allocations = inventory ?? [];
  const tierIds = [...new Set(allocations.map((allocation) => allocation.tier_id))];
  const { data: tierPricing, error: tierPricingError } = tierIds.length
    ? await supabase
        .from("ticket_tiers")
        .select(
          "id, price_usd, price_cdf, seller_markup_usd, seller_markup_cdf, seller_commission_type, seller_commission_rate_pct, seller_commission_fixed_usd, seller_commission_fixed_cdf",
        )
        .in("id", tierIds)
    : { data: [], error: null };

  if (tierPricingError) {
    throw new Error(`Impossible de charger les tarifs vendeur : ${tierPricingError.message}`);
  }

  const pricingByTier = new Map(
    (tierPricing ?? []).map((tier) => {
      const type = tier.seller_commission_type === "fixed"
        ? "fixed"
        : "percent";
      return [
        tier.id,
        {
          usd: {
            total: addMoneyAmounts(tier.price_usd, tier.seller_markup_usd),
            commission: calculateSellerCommissionAmount({
              markup: tier.seller_markup_usd,
              type,
              ratePct: tier.seller_commission_rate_pct,
              fixedAmount: tier.seller_commission_fixed_usd,
            }),
          },
          cdf: {
            total: addMoneyAmounts(tier.price_cdf, tier.seller_markup_cdf),
            commission: calculateSellerCommissionAmount({
              markup: tier.seller_markup_cdf,
              type,
              ratePct: tier.seller_commission_rate_pct,
              fixedAmount: tier.seller_commission_fixed_cdf,
            }),
          },
        },
      ] as const;
    }),
  );

  const { data: wallets, error: walletsError } = await supabase
    .from("seller_wallets")
    .select(
      "id, currency, available_balance, pending_balance, reserved_balance, withdrawn_total",
    )
    .eq("seller_id", profile.id)
    .order("currency");

  if (walletsError) {
    throw new Error(`Impossible de charger les portefeuilles : ${walletsError.message}`);
  }

  if (
    profile.role === "vendeur"
    && (!wallets?.some((wallet) => wallet.currency === "USD")
      || !wallets.some((wallet) => wallet.currency === "CDF"))
  ) {
    throw new Error(
      "Les portefeuilles USD/CDF ne sont pas initialisés. Vérifiez la migration 020.",
    );
  }

  const [{ data: withdrawalMethods }, { data: withdrawalRequests }] =
    await Promise.all([
      supabase
        .from("seller_withdrawal_methods")
        .select(
          "id, currency, label, provider_code, instructions, min_amount, max_amount",
        )
        .eq("is_active", true)
        .order("currency")
        .order("label"),
      profile.role === "vendeur"
        ? supabase
            .from("seller_withdrawal_requests")
            .select(
              "id, currency, amount, status, external_reference, proof_note, rejection_reason, paid_at, created_at, payout_method_id",
            )
            .eq("seller_id", profile.id)
            .order("created_at", { ascending: false })
        : { data: [] },
    ]);

  const { data: attempts, error: attemptsError } = await supabase
    .from("payment_attempts")
    .select(
      "id, reference, status, total_price, currency, ticket_id, buyer_name, buyer_phone, created_at",
    )
    .eq("seller_id", profile.id)
    .eq("provider", "mock")
    .order("created_at", { ascending: false })
    .limit(30);

  if (attemptsError) {
    throw new Error(`Impossible de charger les paiements : ${attemptsError.message}`);
  }

  const availableAllocations = allocations.filter(
    (allocation) => Number(allocation.remaining_quantity) > 0,
  );
  const walletByCurrency = new Map(
    (wallets ?? []).map((wallet) => [wallet.currency, wallet]),
  );
  const totals = allocations.reduce(
    (summary, allocation) => ({
      allocated: summary.allocated + Number(allocation.allocated_quantity),
      activated: summary.activated + Number(allocation.activated_quantity),
      pending: summary.pending + Number(allocation.pending_quantity),
      remaining: summary.remaining + Number(allocation.remaining_quantity),
    }),
    { allocated: 0, activated: 0, pending: 0, remaining: 0 },
  );

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6 lg:py-10">
      <section className="rounded-3xl bg-gradient-to-br from-zinc-950 via-zinc-900 to-red-950 p-6 text-white shadow-xl sm:p-8">
        <p className="text-xs font-bold uppercase tracking-[0.16em] text-amber-200">
          Espace vendeur
        </p>
        <h1 className="mt-3 text-3xl font-black tracking-tight">
          Mon stock de billets
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-zinc-300">
          Consultez les quantités attribuées par événement et catégorie.
          Chaque demande de paiement en attente réserve temporairement un billet.
        </p>
      </section>

      {profile.role === "vendeur" ? (
        <Card className="rounded-3xl border-zinc-200">
          <CardHeader>
            <CardDescription>Retrait des soldes disponibles</CardDescription>
            <CardTitle>Demander un retrait</CardTitle>
          </CardHeader>
          <CardContent className="space-y-5">
            {pageError === "withdrawal" ? (
              <p className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
                La demande n&apos;a pas pu être créée. Vérifiez le portefeuille,
                le moyen de retrait et le montant.
              </p>
            ) : null}
            <SellerWithdrawalForm
              methods={(withdrawalMethods ?? []) as {
                id: string;
                currency: "USD" | "CDF";
                label: string;
                provider_code: string;
                instructions: string | null;
                min_amount: string | number;
                max_amount: string | number | null;
              }[]}
              action={submitSellerWithdrawal}
            />

            <div>
              <h3 className="font-bold">Demandes et historique</h3>
              {(withdrawalRequests ?? []).length === 0 ? (
                <p className="mt-2 rounded-xl bg-zinc-50 p-3 text-sm text-zinc-500">
                  Aucun retrait demandé.
                </p>
              ) : (
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full min-w-[700px] text-left text-sm">
                    <thead className="bg-zinc-50 text-xs uppercase text-zinc-500">
                      <tr>
                        <th className="px-3 py-2">Date</th>
                        <th className="px-3 py-2">Montant</th>
                        <th className="px-3 py-2">État</th>
                        <th className="px-3 py-2">Référence / motif</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(withdrawalRequests ?? []).map((request) => (
                        <tr key={request.id} className="border-t">
                          <td className="px-3 py-3">
                            {new Date(request.created_at).toLocaleString("fr-FR")}
                          </td>
                          <td className="px-3 py-3 font-semibold">
                            {isWalletCurrency(request.currency)
                              ? formatWalletAmount(request.amount, request.currency)
                              : "Devise invalide"}
                          </td>
                          <td className="px-3 py-3">
                            <Badge variant="outline">{request.status}</Badge>
                          </td>
                          <td className="px-3 py-3">
                            {request.external_reference
                              ?? request.rejection_reason
                              ?? request.proof_note
                              ?? "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: "Billets attribués", value: totals.allocated },
          { label: "Billets activés", value: totals.activated },
          { label: "Paiements en attente", value: totals.pending },
          { label: "Stock restant", value: totals.remaining },
        ].map((item) => (
          <Card key={item.label} className="rounded-2xl border-zinc-200">
            <CardHeader className="pb-2">
              <CardDescription>{item.label}</CardDescription>
              <CardTitle className="text-3xl font-black">
                {item.value}
              </CardTitle>
            </CardHeader>
          </Card>
        ))}
      </div>

      <Card className="overflow-hidden rounded-3xl border-zinc-200">
        <CardHeader className="border-b border-zinc-100">
          <CardDescription>Répartition du stock</CardDescription>
          <CardTitle>Par événement et catégorie</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {allocations.length === 0 ? (
            <p className="m-5 rounded-xl bg-zinc-50 px-4 py-3 text-sm text-zinc-500">
              Aucun stock ne vous a encore été attribué. Contactez un administrateur.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-left text-sm">
                <thead className="bg-zinc-50 text-xs font-semibold uppercase tracking-wide text-zinc-500">
                  <tr>
                    <th className="px-5 py-3">Événement</th>
                    <th className="px-5 py-3">Catégorie</th>
                    <th className="px-5 py-3">Prix client / commission</th>
                    <th className="px-5 py-3">Attribués</th>
                    <th className="px-5 py-3">Activés</th>
                    <th className="px-5 py-3">En attente</th>
                    <th className="px-5 py-3">Restants</th>
                  </tr>
                </thead>
                <tbody>
                  {allocations.map((allocation) => (
                    <tr
                      key={`${allocation.event_id}-${allocation.tier_id}`}
                      className="border-t border-zinc-100"
                    >
                      <td className="px-5 py-4 font-medium text-zinc-900">
                        {allocation.event_name}
                      </td>
                      <td className="px-5 py-4">
                        <div className="font-semibold text-zinc-900">
                          {allocation.tier_name}
                        </div>
                      </td>
                      <td className="px-5 py-4 text-xs">
                        {(["USD", "CDF"] as const).map((currency) => {
                          const price = pricingByTier.get(allocation.tier_id);
                          const amounts = currency === "USD" ? price?.usd : price?.cdf;
                          return (
                            <p key={currency}>
                              <span className="font-semibold">{currency}:</span>{" "}
                              {amounts
                                ? `${formatWalletAmount(amounts.total, currency)} · commission ${formatWalletAmount(amounts.commission, currency)}`
                                : "non configuré"}
                            </p>
                          );
                        })}
                      </td>
                      <td className="px-5 py-4">
                        {allocation.allocated_quantity}
                      </td>
                      <td className="px-5 py-4">
                        <Badge className="rounded-full bg-emerald-700">
                          {allocation.activated_quantity}
                        </Badge>
                      </td>
                      <td className="px-5 py-4">
                        {allocation.pending_quantity}
                      </td>
                      <td className="px-5 py-4 font-bold text-zinc-900">
                        {allocation.remaining_quantity}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <section className="space-y-4">
        <div>
          <h2 className="text-xl font-bold text-zinc-950">
            Portefeuilles monétaires
          </h2>
          <p className="mt-1 text-sm text-zinc-500">
            Les soldes USD et CDF sont indépendants. Aucune conversion entre
            devises n&apos;est appliquée.
          </p>
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          {(["USD", "CDF"] as const).map((currency) => {
            const wallet = walletByCurrency.get(currency);
            const balances = [
              ["Disponible", wallet?.available_balance],
              ["En attente", wallet?.pending_balance],
              ["Réservé", wallet?.reserved_balance],
              ["Retiré", wallet?.withdrawn_total],
            ] as const;

            return (
              <Card key={currency} className="rounded-3xl border-zinc-200">
                <CardHeader className="border-b border-zinc-100">
                  <CardDescription>Portefeuille {currency}</CardDescription>
                  <CardTitle>{currency}</CardTitle>
                </CardHeader>
                <CardContent className="grid gap-3 p-5 sm:grid-cols-2">
                  {balances.map(([label, amount]) => (
                    <div key={label} className="rounded-xl bg-zinc-50 p-3">
                      <p className="text-xs font-medium text-zinc-500">
                        {label}
                      </p>
                      <p className="mt-1 font-bold text-zinc-900">
                        {wallet
                          ? formatWalletAmount(amount ?? 0, currency)
                          : profile.role === "vendeur"
                            ? "Non initialisé"
                            : "—"}
                      </p>
                    </div>
                  ))}
                </CardContent>
              </Card>
            );
          })}
        </div>
      </section>

      <p className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm leading-6 text-amber-950">
        Le nombre restant tient compte des billets déjà réservés par une
        demande en attente. Un échec ou une annulation libérera ce stock ;
        seul un paiement confirmé activera le billet.
      </p>

      {profile.role === "vendeur" ? (
        <Card className="rounded-3xl border-zinc-200">
          <CardHeader>
            <CardDescription>Vente par Mobile Money</CardDescription>
            <CardTitle>Créer une demande de paiement</CardTitle>
          </CardHeader>
          <CardContent>
            {pageError === "payment" ? (
              <p
                className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
                role="alert"
              >
                La demande n&apos;a pas pu être créée. Vérifiez le stock restant
                et les coordonnées du client.
              </p>
            ) : null}
            {!mockPaymentsEnabled ? (
              <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
                Seul le mode mock est disponible. Aucun paiement FlexPay réel
                ne sera initié.
              </p>
            ) : availableAllocations.length === 0 ? (
              <p className="rounded-xl bg-zinc-50 px-4 py-3 text-sm text-zinc-500">
                Aucun billet restant ne vous est attribué.
              </p>
            ) : (
              <form
                action={initiateSellerPayment}
                className="grid gap-4 md:grid-cols-2"
              >
                <div className="grid gap-2 md:col-span-2">
                  <Label htmlFor="seller-payment-tier">
                    Catégorie dans votre stock
                  </Label>
                  <select
                    id="seller-payment-tier"
                    name="tier_id"
                    className="h-11 rounded-xl border border-zinc-200 bg-white px-3 text-sm"
                    required
                    defaultValue={availableAllocations[0]?.tier_id}
                  >
                    {availableAllocations.map((allocation) => (
                      <option key={allocation.tier_id} value={allocation.tier_id}>
                        {allocation.event_name} · {allocation.tier_name} · USD{" "}
                        {pricingByTier.get(allocation.tier_id)?.usd.total ?? "—"} / CDF{" "}
                        {pricingByTier.get(allocation.tier_id)?.cdf.total ?? "—"} ·{" "}
                        {allocation.remaining_quantity} restant(s)
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid gap-2 md:col-span-2">
                  <Label htmlFor="seller-payment-currency">Devise du paiement</Label>
                  <select
                    id="seller-payment-currency"
                    name="currency"
                    className="h-11 rounded-xl border border-zinc-200 bg-white px-3 text-sm"
                    required
                    defaultValue="USD"
                  >
                    <option value="USD">USD</option>
                    <option value="CDF">CDF</option>
                  </select>
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="seller-buyer-name">Nom du client</Label>
                  <Input
                    id="seller-buyer-name"
                    name="buyer_name"
                    autoComplete="name"
                    maxLength={120}
                    required
                  />
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="seller-buyer-phone">
                    Numéro Mobile Money du client
                  </Label>
                  <Input
                    id="seller-buyer-phone"
                    name="buyer_phone"
                    type="tel"
                    autoComplete="tel"
                    maxLength={40}
                    required
                  />
                </div>
                <p className="text-sm leading-6 text-zinc-500 md:col-span-2">
                  Le client peut utiliser son solde Mobile Money ou déposer du
                  cash sur son propre compte. Une place de votre stock sera
                  réservée pendant le paiement.
                </p>
                <div className="md:col-span-2">
                  <Button type="submit" className="h-11 rounded-xl px-5">
                    Créer la demande mock
                  </Button>
                </div>
              </form>
            )}
          </CardContent>
        </Card>
      ) : null}

      {profile.role === "vendeur" ? (
        <Card className="overflow-hidden rounded-3xl border-zinc-200">
          <CardHeader className="border-b border-zinc-100">
            <CardDescription>Suivi vendeur</CardDescription>
            <CardTitle>Demandes de paiement</CardTitle>
          </CardHeader>
          <CardContent className="p-5">
            <SellerPaymentActivity
              sellerId={profile.id}
              initialAttempts={(attempts ?? []) as SellerPaymentAttempt[]}
            />
          </CardContent>
        </Card>
      ) : null}

    </div>
  );
}
