import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { requireRole } from "@/lib/auth/guards";
import { createAdminClient } from "@/lib/supabase/admin";
import { setSellerAllocation, updateSeller } from "@/app/vendeur/actions";
import { SellerBuyersLive } from "@/components/admin/seller-buyers-live";
import type { LiveBuyer } from "@/components/admin/seller-buyers-live";
import { formatWalletAmount } from "@/lib/wallets/format-money";

export const instant = false;

export default async function SellersAdminPage() {
  await requireRole(["admin"]);
  const admin = createAdminClient();

  const { data: sellers, error } = await admin
    .from("profiles")
    .select(
      "id, role, is_active, display_name",
    )
    .eq("role", "vendeur")
    .order("display_name");

  if (error) {
    throw new Error(error.message);
  }

  const [
    { data: allocationInventory, error: inventoryError },
    { data: tiers, error: tiersError },
  ] = await Promise.all([
    admin
      .from("seller_allocation_inventory")
      .select("*")
      .order("event_name")
      .order("tier_name"),
    admin
      .from("ticket_tiers")
      .select("id, event_id, name, price_usd, events(name)")
      .order("name"),
  ]);

  if (inventoryError) {
    throw new Error(inventoryError.message);
  }
  if (tiersError) {
    throw new Error(tiersError.message);
  }

  const { data: ticketSales } = await admin
    .from("tickets")
    .select("seller_id")
    .not("seller_id", "is", null);

  const { data: liveTickets } = await admin
    .from("tickets")
    .select(
      "id, ticket_code, seller_id, buyer_name, buyer_phone, status, created_at",
    )
    .not("seller_id", "is", null)
    .order("created_at", { ascending: false })
    .limit(100);

  const sellerList = sellers ?? [];
  const sellerIds = sellerList.map((seller) => seller.id);
  const { data: sellerWallets, error: sellerWalletsError } = sellerIds.length
    ? await admin
        .from("seller_wallets")
        .select(
          "seller_id, currency, available_balance, pending_balance, reserved_balance, withdrawn_total",
        )
        .in("seller_id", sellerIds)
    : { data: [], error: null };

  if (sellerWalletsError) {
    throw new Error(
      `Impossible de charger les portefeuilles vendeurs : ${sellerWalletsError.message}`,
    );
  }

  const walletsBySeller = new Map();
  for (const wallet of sellerWallets ?? []) {
    const currencies = walletsBySeller.get(wallet.seller_id) ?? new Map();
    currencies.set(wallet.currency, wallet);
    walletsBySeller.set(wallet.seller_id, currencies);
  }

  const sellerNames = Object.fromEntries(
    (sellers ?? []).map((seller) => [
      seller.id,
      seller.display_name || "Vendeur sans nom",
    ]),
  );

  const activeSellerCount = sellerList.filter(
    (seller) => seller.is_active,
  ).length;
  const leaderboard = sellerList
    .map((seller) => ({
      id: seller.id,
      name: seller.display_name || "Vendeur sans nom",
      tickets: (ticketSales ?? []).filter(
        (ticket) => ticket.seller_id === seller.id,
      ).length,
    }))
    .sort((first, second) => second.tickets - first.tickets);

  return (
    <div className="mx-auto max-w-7xl space-y-8 px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
      <section className="relative isolate overflow-hidden rounded-[2rem] bg-gradient-to-br from-[#171511] via-[#211814] to-[#5a211a] p-6 text-white shadow-xl shadow-zinc-900/10 sm:p-8">
        <div
          aria-hidden="true"
          className="absolute -right-20 -top-28 size-80 rounded-full border border-white/10 bg-white/[0.04]"
        />
        <div className="relative flex flex-wrap items-end justify-between gap-5">
          <div>
            <p className="inline-flex items-center gap-2 rounded-full border border-amber-200/20 bg-white/[0.06] px-3 py-1.5 text-xs font-bold uppercase tracking-[0.16em] text-amber-200">
              Équipe commerciale
            </p>
            <h1 className="mt-4 text-3xl font-black tracking-[-0.045em] sm:text-4xl">
              Stocks vendeurs
            </h1>
            <p className="mt-2 max-w-xl text-sm leading-6 text-zinc-300">
              Attribuez un quota par événement et catégorie, puis suivez son utilisation.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <span className="rounded-xl border border-white/15 bg-white/[0.06] px-4 py-3 text-sm font-semibold">
              {sellerList.length} vendeurs
            </span>
            <span className="rounded-xl border border-emerald-200/20 bg-emerald-400/10 px-4 py-3 text-sm font-semibold text-emerald-100">
              {activeSellerCount} actifs
            </span>
          </div>
        </div>
      </section>

      <Card className="rounded-3xl border-zinc-200/80 bg-white shadow-sm">
        <CardHeader className="border-b border-zinc-100 px-5 py-5 sm:px-6">
          <CardDescription>Classement général</CardDescription>
          <CardTitle className="mt-1 text-xl font-bold">
            Performance des vendeurs
          </CardTitle>
        </CardHeader>
        <CardContent className="p-5 sm:p-6">
          {leaderboard.length === 0 ? (
            <p className="rounded-xl bg-zinc-50 px-4 py-3 text-sm text-zinc-500">
              Aucun vendeur enregistré.
            </p>
          ) : (
            <ol className="grid gap-3 md:grid-cols-2">
              {leaderboard.map((seller, index) => (
                <li
                  key={seller.id}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-zinc-200 bg-zinc-50/70 px-4 py-3"
                >
                  <span className="flex min-w-0 items-center gap-3 font-semibold text-zinc-900">
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-zinc-900 text-sm font-bold text-white">
                      {index + 1}
                    </span>
                    <span className="truncate">{seller.name}</span>
                  </span>
                  <span className="shrink-0 text-right text-xs text-zinc-500">
                    <strong className="block text-sm text-zinc-900">
                      {seller.tickets} billet(s) vendu(s)
                    </strong>
                  </span>
                </li>
              ))}
            </ol>
          )}
        </CardContent>
      </Card>

      <Card className="rounded-3xl border-zinc-200/80 bg-white shadow-sm">
        <CardHeader className="border-b border-zinc-100 px-5 py-5 sm:px-6">
          <CardDescription>Suivi opérationnel en temps réel</CardDescription>
          <CardTitle className="mt-1 text-xl font-bold">
            Acheteurs par vendeur
          </CardTitle>
        </CardHeader>
        <CardContent className="p-5 sm:p-6">
          <SellerBuyersLive
            initialBuyers={(liveTickets ?? []) as LiveBuyer[]}
            sellerNames={sellerNames}
          />
        </CardContent>
      </Card>

      <Card className="overflow-hidden rounded-3xl border-zinc-200/80 bg-white shadow-sm">
        <CardHeader className="border-b border-zinc-100 px-5 py-5 sm:px-6">
          <CardDescription>Liste des comptes vendeurs</CardDescription>
          <CardTitle className="mt-1 text-xl font-bold">Vendeurs</CardTitle>
        </CardHeader>
        <CardContent className="p-5 sm:p-6">
          {(sellers ?? []).length === 0 ? (
            <p className="rounded-xl bg-zinc-50 px-4 py-3 text-sm text-zinc-500">
              Aucun vendeur enregistré.
            </p>
          ) : (
            <div className="space-y-6">
              {(sellers ?? []).map((seller) => {
                const sellerInventory = (allocationInventory ?? []).filter(
                  (allocation) => allocation.seller_id === seller.id,
                );
                const sellerWalletsByCurrency = walletsBySeller.get(seller.id);

                return (
                  <div
                    key={seller.id}
                    className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm sm:p-5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="text-base font-bold text-zinc-900">
                          {seller.display_name || "Vendeur sans nom"}
                        </p>
                        <p className="mt-1 break-all font-mono text-xs text-zinc-400">
                          {seller.id}
                        </p>
                      </div>
                      <Badge
                        variant={seller.is_active ? "default" : "outline"}
                        className={
                          seller.is_active
                            ? "rounded-full bg-emerald-700 px-3 py-1"
                            : "rounded-full px-3 py-1"
                        }
                      >
                        {seller.is_active ? "Actif" : "Inactif"}
                      </Badge>
                    </div>

                    <div className="mt-4">
                      <h3 className="text-sm font-semibold text-zinc-800">
                        Portefeuilles monétaires indépendants
                      </h3>
                      <div className="mt-2 grid gap-3 lg:grid-cols-2">
                        {(["USD", "CDF"] as const).map((currency) => {
                          const wallet = sellerWalletsByCurrency?.get(currency);
                          const balances = [
                            ["Disponible", wallet?.available_balance],
                            ["En attente", wallet?.pending_balance],
                            ["Réservé", wallet?.reserved_balance],
                            ["Retiré", wallet?.withdrawn_total],
                          ] as const;

                          return (
                            <section
                              key={currency}
                              aria-label={`Portefeuille ${currency}`}
                              className="rounded-xl border border-zinc-200 bg-zinc-50 p-3"
                            >
                              <h4 className="font-bold text-zinc-900">
                                {currency}
                              </h4>
                              <dl className="mt-2 grid grid-cols-2 gap-2">
                                {balances.map(([label, amount]) => (
                                  <div
                                    key={label}
                                    className="rounded-lg bg-white p-2"
                                  >
                                    <dt className="text-xs text-zinc-500">
                                      {label}
                                    </dt>
                                    <dd className="mt-1 text-sm font-semibold text-zinc-900">
                                      {wallet
                                        ? formatWalletAmount(amount ?? 0, currency)
                                        : "Non initialisé"}
                                    </dd>
                                  </div>
                                ))}
                              </dl>
                            </section>
                          );
                        })}
                      </div>
                    </div>

                    <div className="mt-5 rounded-2xl border border-zinc-200 bg-zinc-50/70 p-4">
                      <p className="text-sm font-semibold text-zinc-800">
                        Attribuer du stock
                      </p>
                      <form
                        action={setSellerAllocation}
                        className="mt-4 grid gap-4 sm:grid-cols-2"
                      >
                        <input type="hidden" name="seller_id" value={seller.id} />
                        <div className="grid gap-2">
                          <Label htmlFor={`tier-${seller.id}`}>
                            Événement · catégorie
                          </Label>
                          <select
                            id={`tier-${seller.id}`}
                            name="tier_id"
                            className="h-11 rounded-xl border border-zinc-200 bg-white px-3 text-sm"
                            required
                            defaultValue=""
                          >
                            <option value="" disabled>
                              Sélectionner une catégorie
                            </option>
                            {(tiers ?? []).map((tier) => {
                              const event = Array.isArray(tier.events)
                                ? tier.events[0]
                                : tier.events;
                              return (
                                <option key={tier.id} value={tier.id}>
                                  {event?.name ?? "Événement"} · {tier.name}
                                </option>
                              );
                            })}
                          </select>
                        </div>
                        <div className="grid gap-2">
                          <Label>Nouvelle quantité totale attribuée</Label>
                          <Input
                            name="allocated_quantity"
                            type="number"
                            min="0"
                            step="1"
                            className="h-11 rounded-xl border-zinc-200 bg-white"
                            required
                          />
                          <p className="text-xs text-zinc-500">
                            Remplace le total actuel. 0 retire l&apos;allocation si aucun billet n&apos;est réservé.
                          </p>
                        </div>
                        <div className="sm:col-span-2">
                          <Button
                            type="submit"
                            className="h-10 rounded-xl bg-zinc-950 px-4 text-white hover:bg-zinc-800"
                          >
                            Enregistrer l&apos;attribution
                          </Button>
                        </div>
                      </form>
                    </div>
                    <div className="mt-4">
                      <h3 className="text-sm font-semibold text-zinc-800">
                        Stocks attribués
                      </h3>
                      {sellerInventory.length === 0 ? (
                        <p className="mt-2 rounded-xl bg-zinc-50 px-4 py-3 text-sm text-zinc-500">
                          Aucun stock attribué.
                        </p>
                      ) : (
                        <div className="mt-2 overflow-x-auto rounded-xl border border-zinc-200">
                          <table className="w-full min-w-[640px] text-left text-sm">
                            <thead className="bg-zinc-50 text-xs text-zinc-500">
                              <tr>
                                <th className="px-3 py-2">Événement / catégorie</th>
                                <th className="px-3 py-2">Attribués</th>
                                <th className="px-3 py-2">Activés</th>
                                <th className="px-3 py-2">En attente</th>
                                <th className="px-3 py-2">Restants</th>
                              </tr>
                            </thead>
                            <tbody>
                              {sellerInventory.map((allocation) => (
                                <tr
                                  key={`${allocation.seller_id}-${allocation.tier_id}`}
                                  className="border-t border-zinc-100"
                                >
                                  <td className="px-3 py-2 font-medium">
                                    {allocation.event_name} · {allocation.tier_name}
                                  </td>
                                  <td className="px-3 py-2">
                                    {allocation.allocated_quantity}
                                  </td>
                                  <td className="px-3 py-2">
                                    {allocation.activated_quantity}
                                  </td>
                                  <td className="px-3 py-2">
                                    {allocation.pending_quantity}
                                  </td>
                                  <td className="px-3 py-2 font-semibold">
                                    {allocation.remaining_quantity}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                    <details className="mt-3 rounded-2xl border border-zinc-200 bg-zinc-50/70 p-4">
                      <summary className="cursor-pointer text-sm font-semibold text-zinc-800">
                        Modifier le statut du vendeur
                      </summary>
                      <form
                        action={updateSeller}
                        className="mt-4 flex flex-wrap items-end gap-3"
                      >
                        <input type="hidden" name="seller_id" value={seller.id} />
                        <div className="grid gap-2">
                          <Label>Statut</Label>
                          <select
                            name="is_active"
                            className="h-11 rounded-xl border border-zinc-200 bg-white px-3 text-sm"
                            defaultValue={seller.is_active ? "true" : "false"}
                          >
                            <option value="true">Actif</option>
                            <option value="false">Inactif</option>
                          </select>
                        </div>
                        <Button
                          type="submit"
                          variant="outline"
                          className="h-10 rounded-xl px-4"
                        >
                          Enregistrer
                        </Button>
                      </form>
                    </details>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
