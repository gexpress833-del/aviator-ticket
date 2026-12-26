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
  recordSellerSettlement,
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
      "id, role, is_active, display_name, points_balance, max_unsettled_cash, unsettled_cash, cash_ticket_limit",
    )
    .eq("role", "vendeur")
    .order("display_name");

  if (error) {
    throw new Error(error.message);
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
  const totalUnsettledCash = sellerList.reduce(
    (total, seller) => total + Number(seller.unsettled_cash ?? 0),
    0,
  );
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
              Portefeuilles vendeurs
            </h1>
            <p className="mt-2 max-w-xl text-sm leading-6 text-zinc-300">
              Suivez les ventes, les reversements et les points de votre équipe.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <span className="rounded-xl border border-white/15 bg-white/[0.06] px-4 py-3 text-sm font-semibold">
              {sellerList.length} vendeurs
            </span>
            <span className="rounded-xl border border-emerald-200/20 bg-emerald-400/10 px-4 py-3 text-sm font-semibold text-emerald-100">
              {activeSellerCount} actifs
            </span>
            <span className="rounded-xl border border-amber-200/20 bg-amber-300/10 px-4 py-3 text-sm font-semibold text-amber-100">
              {totalUnsettledCash.toFixed(2)} USD en caisse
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
                const cash = Number(seller.unsettled_cash ?? 0);
                const limit = Number(seller.max_unsettled_cash ?? 0);
                const percentage = limit > 0
                  ? Math.min(Math.round((cash / limit) * 100), 100)
                  : cash > 0
                    ? 100
                    : 0;
                const atLimit = limit > 0
                  ? cash >= limit
                  : cash > 0;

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

                    <div className="mt-4 grid gap-3 sm:grid-cols-3">
                      <div className="rounded-xl bg-zinc-50 p-3">
                        <p className="text-xs font-medium text-zinc-500">
                          Cash non reversé
                        </p>
                        <p className="mt-1 text-sm font-bold text-zinc-900">
                          {cash.toFixed(2)} USD
                        </p>
                      </div>
                      <div className="rounded-xl bg-zinc-50 p-3">
                        <p className="text-xs font-medium text-zinc-500">
                          Plafond cash
                        </p>
                        <p className="mt-1 text-sm font-bold text-zinc-900">
                          {limit.toFixed(2)} USD
                        </p>
                      </div>
                      <div className="rounded-xl bg-zinc-50 p-3">
                        <p className="text-xs font-medium text-zinc-500">
                          Points
                        </p>
                        <p className="mt-1 text-sm font-bold text-zinc-900">
                          {Number(seller.points_balance ?? 0).toFixed(2)}
                        </p>
                      </div>
                    </div>

                    <div className="mt-4 h-2 overflow-hidden rounded-full bg-zinc-100">
                      <div
                        className={
                          atLimit
                            ? "h-full rounded-full bg-red-600"
                            : percentage >= 80
                              ? "h-full rounded-full bg-amber-500"
                              : "h-full rounded-full bg-emerald-600"
                        }
                        style={{ width: `${percentage}%` }}
                      />
                    </div>

                    <details className="mt-5 rounded-2xl border border-zinc-200 bg-zinc-50/70 p-4">
                      <summary className="cursor-pointer text-sm font-semibold text-zinc-800">
                        Modifier le vendeur
                      </summary>
                      <form
                        action={updateSeller}
                        className="mt-4 grid gap-4 sm:grid-cols-2"
                      >
                        <input type="hidden" name="seller_id" value={seller.id} />
                        <div className="grid gap-2">
                          <Label>Plafond cash USD</Label>
                          <Input
                            name="max_unsettled_cash"
                            type="number"
                            min="0"
                            step="0.01"
                            defaultValue={limit}
                            className="h-11 rounded-xl border-zinc-200 bg-white"
                            required
                          />
                        </div>
                        <div className="grid gap-2">
                          <Label>Billets cash en attente max.</Label>
                          <Input
                            name="cash_ticket_limit"
                            type="number"
                            min="0"
                            step="1"
                            defaultValue={Number(
                              seller.cash_ticket_limit ?? 10,
                            )}
                            className="h-11 rounded-xl border-zinc-200 bg-white"
                            required
                          />
                        </div>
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
                        <div className="sm:col-span-2">
                          <Button
                            type="submit"
                            variant="outline"
                            className="h-10 rounded-xl px-4"
                          >
                            Enregistrer
                          </Button>
                        </div>
                      </form>
                    </details>

                    <details className="mt-3 rounded-2xl border border-zinc-200 bg-zinc-50/70 p-4">
                      <summary className="cursor-pointer text-sm font-semibold text-zinc-800">
                        Enregistrer un reversement
                      </summary>
                      <form
                        action={recordSellerSettlement}
                        className="mt-4 grid gap-4 sm:grid-cols-2"
                      >
                        <input type="hidden" name="seller_id" value={seller.id} />
                        <div className="grid gap-2">
                          <Label>Montant USD</Label>
                          <Input
                            name="amount_usd"
                            type="number"
                            min="0.01"
                            max={cash}
                            step="0.01"
                            className="h-11 rounded-xl border-zinc-200 bg-white"
                            required
                          />
                        </div>
                        <div className="grid gap-2">
                          <Label>Motif</Label>
                          <Input
                            name="reason"
                            placeholder="Remise en caisse"
                            className="h-11 rounded-xl border-zinc-200 bg-white"
                            required
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <Button
                            type="submit"
                            className="h-11 rounded-xl bg-zinc-950 px-5 text-white hover:bg-zinc-800"
                            disabled={cash <= 0}
                          >
                            Valider le reversement
                          </Button>
                        </div>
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
                            disabled={Number(seller.points_balance ?? 0) <= 0}
                          >
                            Valider le paiement
                          </Button>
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
    </div>
  );
}
