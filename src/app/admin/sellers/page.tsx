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
import {
  adjustSellerPoints,
  paySellerPoints,
  setSellerAllocation,
  updateSeller,
} from "@/app/vendeur/actions";
import { SellerBuyersLive } from "@/components/admin/seller-buyers-live";
import type { LiveBuyer } from "@/components/admin/seller-buyers-live";

export const instant = false;

export default async function SellersAdminPage() {
  await requireRole(["admin"]);
  const admin = createAdminClient();

  const { data: sellers, error } = await admin
    .from("profiles")
    .select(
      "id, role, is_active, display_name, points_balance, points_debt",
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

  const { data: pointHistory, error: pointHistoryError } = await admin
    .from("point_transactions")
    .select("seller_id, ticket_id, type, points, balance_after, debt_after, reason, created_at")
    .order("created_at", { ascending: false })
    .limit(100);

  if (pointHistoryError) {
    throw new Error(`Impossible de charger le grand livre : ${pointHistoryError.message}`);
  }

  const sellerNames = Object.fromEntries(
    (sellers ?? []).map((seller) => [
      seller.id,
      seller.display_name || "Vendeur sans nom",
    ]),
  );

  const sellerList = sellers ?? [];
  const activeSellerCount = sellerList.filter(
    (seller) => seller.is_active,
  ).length;
  const leaderboard = sellerList
    .map((seller) => ({
      id: seller.id,
      name: seller.display_name || "Vendeur sans nom",
      points: Number(seller.points_balance ?? 0),
      tickets: (ticketSales ?? []).filter(
        (ticket) => ticket.seller_id === seller.id,
      ).length,
    }))
    .sort(
      (first, second) =>
        second.points - first.points
        || second.tickets - first.tickets,
    );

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
                      {seller.points.toFixed(2)} pts
                    </strong>
                    {seller.tickets} billet(s) vendus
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

                    <div className="mt-4 grid gap-3 sm:grid-cols-2">
                      <div className="rounded-xl bg-zinc-50 p-3">
                        <p className="text-xs font-medium text-zinc-500">
                          Points
                        </p>
                        <p className="mt-1 text-sm font-bold text-zinc-900">
                          {Number(seller.points_balance ?? 0).toFixed(2)}
                        </p>
                      </div>
                      <div className="rounded-xl bg-red-50 p-3">
                        <p className="text-xs font-medium text-red-700">
                          Dette de points
                        </p>
                        <p className="mt-1 text-sm font-bold text-red-900">
                          {Number(seller.points_debt ?? 0).toFixed(2)}
                        </p>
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
                    <details className="mt-3 rounded-2xl border border-zinc-200 bg-zinc-50/70 p-4">
                      <summary className="cursor-pointer text-sm font-semibold text-zinc-800">
                        Payer / convertir des points
                      </summary>
                      <form
                        action={paySellerPoints}
                        className="mt-4 grid gap-4 sm:grid-cols-2"
                      >
                        <input type="hidden" name="seller_id" value={seller.id} />
                        <div className="grid gap-2">
                          <Label>Points à payer</Label>
                          <Input
                            name="amount"
                            type="number"
                            min="0.01"
                            max={Number(seller.points_balance ?? 0)}
                            step="0.01"
                            className="h-11 rounded-xl border-zinc-200 bg-white"
                            required
                          />
                        </div>
                        <div className="grid gap-2">
                          <Label>Motif</Label>
                          <Input
                            name="reason"
                            placeholder="Paiement des points"
                            className="h-11 rounded-xl border-zinc-200 bg-white"
                            required
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <Button
                            type="submit"
                            className="h-11 rounded-xl bg-zinc-950 px-5 text-white hover:bg-zinc-800"
                            disabled={
                              Number(seller.points_balance ?? 0) <= 0
                              || Number(seller.points_debt ?? 0) > 0
                            }
                          >
                            Valider le paiement
                          </Button>
                          {Number(seller.points_debt ?? 0) > 0 ? (
                            <p className="text-sm text-red-700 sm:col-span-2">
                              Le versement est bloqué jusqu&apos;à compensation
                              de la dette par les points futurs.
                            </p>
                          ) : null}
                        </div>
                      </form>
                    </details>

                    <details className="mt-3 rounded-2xl border border-zinc-200 bg-zinc-50/70 p-4">
                      <summary className="cursor-pointer text-sm font-semibold text-zinc-800">
                        Ajustement manuel de points
                      </summary>
                      <form
                        action={adjustSellerPoints}
                        className="mt-4 grid gap-4 sm:grid-cols-2"
                      >
                        <input type="hidden" name="seller_id" value={seller.id} />
                        <div className="grid gap-2">
                          <Label>Montant (+ ou -)</Label>
                          <Input
                            name="amount"
                            type="number"
                            step="0.01"
                            className="h-11 rounded-xl border-zinc-200 bg-white"
                            required
                          />
                        </div>
                        <div className="grid gap-2">
                          <Label>Motif obligatoire</Label>
                          <Input
                            name="reason"
                            placeholder="Motif de régularisation"
                            className="h-11 rounded-xl border-zinc-200 bg-white"
                            required
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <Button
                            type="submit"
                            variant="outline"
                            className="h-10 rounded-xl px-4"
                          >
                            Appliquer l&apos;ajustement
                          </Button>
                        </div>
                      </form>
                    </details>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
      <Card className="overflow-hidden rounded-3xl border-zinc-200">
        <CardHeader className="border-b border-zinc-100">
          <CardDescription>Traçabilité comptable</CardDescription>
          <CardTitle>Écritures récentes des vendeurs</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {(pointHistory ?? []).length === 0 ? (
            <p className="p-5 text-sm text-zinc-500">
              Aucune écriture de points pour le moment.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px] text-left text-sm">
                <thead className="bg-zinc-50 text-xs font-semibold uppercase tracking-wide text-zinc-500">
                  <tr>
                    <th className="px-5 py-3">Date</th>
                    <th className="px-5 py-3">Vendeur</th>
                    <th className="px-5 py-3">Type</th>
                    <th className="px-5 py-3">Variation</th>
                    <th className="px-5 py-3">Solde après</th>
                    <th className="px-5 py-3">Dette après</th>
                    <th className="px-5 py-3">Motif / billet</th>
                  </tr>
                </thead>
                <tbody>
                  {(pointHistory ?? []).map((transaction) => (
                    <tr
                      key={`${transaction.seller_id}-${transaction.created_at}-${transaction.type}-${transaction.points}`}
                      className="border-t border-zinc-100"
                    >
                      <td className="whitespace-nowrap px-5 py-3 text-zinc-500">
                        {new Date(transaction.created_at).toLocaleString("fr-FR")}
                      </td>
                      <td className="px-5 py-3 font-medium">
                        {sellerNames[transaction.seller_id] ?? transaction.seller_id}
                      </td>
                      <td className="px-5 py-3">{transaction.type}</td>
                      <td className="px-5 py-3 font-semibold">
                        {Number(transaction.points) > 0 ? "+" : ""}
                        {Number(transaction.points).toFixed(2)}
                      </td>
                      <td className="px-5 py-3">
                        {Number(transaction.balance_after).toFixed(2)}
                      </td>
                      <td className="px-5 py-3">
                        {Number(transaction.debt_after).toFixed(2)}
                      </td>
                      <td className="max-w-72 px-5 py-3">
                        <p>{transaction.reason ?? "—"}</p>
                        {transaction.ticket_id ? (
                          <p className="mt-1 font-mono text-xs text-zinc-500">
                            {transaction.ticket_id}
                          </p>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
