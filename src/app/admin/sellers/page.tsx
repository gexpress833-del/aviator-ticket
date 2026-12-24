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
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-10">
      <div>
        <p className="text-sm font-medium text-red-700">Administration</p>
        <h1 className="mt-1 text-3xl font-bold">Portefeuilles vendeurs</h1>
      </div>

      <Card>
        <CardHeader>
          <CardDescription>Classement général</CardDescription>
          <CardTitle>Leaderboard vendeurs</CardTitle>
        </CardHeader>
        <CardContent>
          {leaderboard.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Aucun vendeur enregistré.
            </p>
          ) : (
            <ol className="space-y-2">
              {leaderboard.map((seller, index) => (
                <li
                  key={seller.id}
                  className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2"
                >
                  <span className="font-medium">
                    {index + 1}. {seller.name}
                  </span>
                  <span className="text-sm text-muted-foreground">
                    {seller.tickets} billet(s) · {seller.points.toFixed(2)} pts
                  </span>
                </li>
              ))}
            </ol>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardDescription>Suivi opérationnel en temps réel</CardDescription>
          <CardTitle>Acheteurs par vendeur</CardTitle>
        </CardHeader>
        <CardContent>
          <SellerBuyersLive
            initialBuyers={(liveTickets ?? []) as LiveBuyer[]}
            sellerNames={sellerNames}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardDescription>Liste des comptes vendeurs</CardDescription>
          <CardTitle>Vendeurs</CardTitle>
        </CardHeader>
        <CardContent>
          {(sellers ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">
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
                  <div key={seller.id} className="rounded-xl border p-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="font-semibold">
                          {seller.display_name || "Vendeur sans nom"}
                        </p>
                        <p className="mt-1 font-mono text-xs text-muted-foreground">
                          {seller.id}
                        </p>
                      </div>
                      <Badge variant={seller.is_active ? "default" : "outline"}>
                        {seller.is_active ? "Actif" : "Inactif"}
                      </Badge>
                    </div>

                    <div className="mt-4 grid gap-3 sm:grid-cols-3">
                      <div className="rounded-lg bg-zinc-50 p-3">
                        <p className="text-xs text-muted-foreground">
                          Cash non reversé
                        </p>
                        <p className="mt-1 font-semibold">
                          {cash.toFixed(2)} USD
                        </p>
                      </div>
                      <div className="rounded-lg bg-zinc-50 p-3">
                        <p className="text-xs text-muted-foreground">
                          Plafond cash
                        </p>
                        <p className="mt-1 font-semibold">
                          {limit.toFixed(2)} USD
                        </p>
                      </div>
                      <div className="rounded-lg bg-zinc-50 p-3">
                        <p className="text-xs text-muted-foreground">
                          Points
                        </p>
                        <p className="mt-1 font-semibold">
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

                    <details className="mt-5 rounded-lg border p-4">
                      <summary className="cursor-pointer font-medium">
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
                            required
                          />
                        </div>
                        <div className="grid gap-2">
                          <Label>Statut</Label>
                          <select
                            name="is_active"
                            className="h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm"
                            defaultValue={seller.is_active ? "true" : "false"}
                          >
                            <option value="true">Actif</option>
                            <option value="false">Inactif</option>
                          </select>
                        </div>
                        <div className="sm:col-span-2">
                          <Button type="submit" variant="outline">
                            Enregistrer
                          </Button>
                        </div>
                      </form>
                    </details>

                    <details className="mt-3 rounded-lg border p-4">
                      <summary className="cursor-pointer font-medium">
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
                            required
                          />
                        </div>
                        <div className="grid gap-2">
                          <Label>Motif</Label>
                          <Input
                            name="reason"
                            placeholder="Remise en caisse"
                            required
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <Button type="submit" disabled={cash <= 0}>
                            Valider le reversement
                          </Button>
                        </div>
                      </form>
                    </details>
                    <details className="mt-3 rounded-lg border p-4">
                      <summary className="cursor-pointer font-medium">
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
                            required
                          />
                        </div>
                        <div className="grid gap-2">
                          <Label>Motif</Label>
                          <Input
                            name="reason"
                            placeholder="Paiement des points"
                            required
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <Button
                            type="submit"
                            disabled={Number(seller.points_balance ?? 0) <= 0}
                          >
                            Valider le paiement
                          </Button>
                        </div>
                      </form>
                    </details>

                    <details className="mt-3 rounded-lg border p-4">
                      <summary className="cursor-pointer font-medium">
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
                            required
                          />
                        </div>
                        <div className="grid gap-2">
                          <Label>Motif obligatoire</Label>
                          <Input
                            name="reason"
                            placeholder="Motif de régularisation"
                            required
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <Button type="submit" variant="outline">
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
