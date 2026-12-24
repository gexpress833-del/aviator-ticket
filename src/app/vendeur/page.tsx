import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { requireRole } from "@/lib/auth/guards";
import { sellPhysicalTicket } from "./actions";

export const instant = false;

export default async function SellerPage() {
  const { profile, supabase } = await requireRole(["vendeur", "admin"]);

  const { data: wallet } = await supabase
    .from("profiles")
    .select("points_balance, max_unsettled_cash, unsettled_cash")
    .eq("id", profile.id)
    .maybeSingle();

  const pointsBalance = Number(wallet?.points_balance ?? profile.points_balance);
  const maxCash = Number(
    wallet?.max_unsettled_cash ?? profile.max_unsettled_cash,
  );
  const cashUnsettled = Number(wallet?.unsettled_cash ?? 0);
  const percentage = maxCash > 0
    ? Math.min(Math.round((cashUnsettled / maxCash) * 100), 100)
    : cashUnsettled > 0
      ? 100
      : 0;
  const blocked = maxCash > 0
    ? cashUnsettled >= maxCash
    : cashUnsettled > 0;

  const { data: recentSales } = await supabase
    .from("tickets")
    .select(
      "id, ticket_code, status, payment_confirmed, created_at, ticket_tiers(name, price_usd)",
    )
    .eq("seller_id", profile.id)
    .order("created_at", { ascending: false })
    .limit(10);

  const { data: pointTransactions } = await supabase
    .from("point_transactions")
    .select(
      "id, type, points, balance_after, reason, reference, created_at",
    )
    .eq("seller_id", profile.id)
    .order("created_at", { ascending: false })
    .limit(20);

  const transactions = pointTransactions ?? [];
  const earnedPoints = transactions
    .filter(
      (transaction) =>
        transaction.type === "sale_reward"
        || (
          transaction.type === "adjustment"
          && Number(transaction.points) > 0
        ),
    )
    .reduce(
      (total, transaction) => total + Number(transaction.points),
      0,
    );
  const paidPoints = transactions
    .filter((transaction) => transaction.type === "payout")
    .reduce(
      (total, transaction) => total + Math.abs(Number(transaction.points)),
      0,
    );

  const { data: events } = await supabase
    .from("events")
    .select("id, name")
    .eq("status", "published")
    .order("starts_at", { ascending: true, nullsFirst: false });

  const eventIds = (events ?? []).map((event) => event.id);
  const { data: tiers } = eventIds.length
    ? await supabase
        .from("ticket_tiers")
        .select("id, event_id, name, price_usd, total_quota, sold_count")
        .in("event_id", eventIds)
        .order("name")
    : { data: [] };

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8">
      {blocked ? (
        <div
          className="rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800"
          role="alert"
        >
          Plafond cash atteint : l&apos;émission de nouveaux billets en cash est
          bloquée jusqu&apos;à validation d&apos;un reversement par l&apos;administrateur.
        </div>
      ) : null}

      <Card>
        <CardHeader>
          <CardDescription>Vente terrain</CardDescription>
          <CardTitle>Nouveau billet physique</CardTitle>
        </CardHeader>
        <CardContent>
          <form action={sellPhysicalTicket} className="grid gap-4 md:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor="seller-event">Événement</Label>
              <select
                id="seller-event"
                name="event_id"
                className="h-9 rounded-lg border border-input bg-transparent px-2.5 text-sm"
                required
              >
                <option value="">Sélectionner</option>
                {(events ?? []).map((event) => (
                  <option key={event.id} value={event.id}>
                    {event.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="seller-tier">Catégorie</Label>
              <select
                id="seller-tier"
                name="tier_id"
                className="h-9 rounded-lg border border-input bg-transparent px-2.5 text-sm"
                required
              >
                <option value="">Sélectionner</option>
                {(tiers ?? [])
                  .filter((tier) => tier.total_quota - tier.sold_count > 0)
                  .map((tier) => (
                    <option key={tier.id} value={tier.id}>
                      {tier.name} - {Number(tier.price_usd).toFixed(2)} USD
                    </option>
                  ))}
              </select>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="seller-buyer-name">Nom de l&apos;acheteur</Label>
              <Input
                id="seller-buyer-name"
                name="buyer_name"
                autoComplete="name"
                required
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="seller-buyer-phone">Téléphone</Label>
              <Input
                id="seller-buyer-phone"
                name="buyer_phone"
                type="tel"
                autoComplete="tel"
                required
              />
            </div>
            <div className="grid gap-2 md:col-span-2">
              <Label htmlFor="seller-payment">Mode de paiement</Label>
              <select
                id="seller-payment"
                name="payment_method"
                className="h-9 rounded-lg border border-input bg-transparent px-2.5 text-sm"
                defaultValue="cash"
              >
                <option value="cash">Cash</option>
                <option value="mobile_money">Mobile Money confirmé (simulation)</option>
              </select>
            </div>
            <div className="md:col-span-2">
              <Button type="submit" size="lg">
                Générer le billet
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader>
            <CardDescription>Cash non reversé</CardDescription>
            <CardTitle>{cashUnsettled.toFixed(2)} USD</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader>
            <CardDescription>Plafond autorisé</CardDescription>
            <CardTitle>{maxCash.toFixed(2)} USD</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader>
            <CardDescription>Solde de points</CardDescription>
            <CardTitle>{pointsBalance.toFixed(2)} pts</CardTitle>
          </CardHeader>
        </Card>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader>
            <CardDescription>Points gagnés</CardDescription>
            <CardTitle>{earnedPoints.toFixed(2)} pts</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader>
            <CardDescription>Points déjà payés</CardDescription>
            <CardTitle>{paidPoints.toFixed(2)} pts</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader>
            <CardDescription>Points disponibles</CardDescription>
            <CardTitle>{pointsBalance.toFixed(2)} pts</CardTitle>
          </CardHeader>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardDescription>Ledger détaillé</CardDescription>
          <CardTitle>Historique des points</CardTitle>
        </CardHeader>
        <CardContent>
          {transactions.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Aucun mouvement de points.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Date</TableHead>
                    <TableHead>Référence</TableHead>
                    <TableHead>Type</TableHead>
                    <TableHead>Variation</TableHead>
                    <TableHead>Solde après</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {transactions.map((transaction) => {
                    const amount = Number(transaction.points);
                    return (
                      <TableRow key={transaction.id}>
                        <TableCell>
                          {new Date(transaction.created_at).toLocaleString("fr-FR")}
                        </TableCell>
                        <TableCell className="font-mono">
                          {transaction.reference ?? "-"}
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant={
                              amount >= 0 ? "secondary" : "destructive"
                            }
                          >
                            {transaction.type}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          {amount >= 0 ? "+" : ""}
                          {amount.toFixed(2)} pts
                        </TableCell>
                        <TableCell>
                          {Number(transaction.balance_after).toFixed(2)} pts
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardDescription>Utilisation du plafond cash</CardDescription>
          <CardTitle>{percentage}%</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="h-3 overflow-hidden rounded-full bg-zinc-100">
            <div
              className={
                percentage >= 100
                  ? "h-full rounded-full bg-red-600"
                  : percentage >= 80
                    ? "h-full rounded-full bg-amber-500"
                    : "h-full rounded-full bg-emerald-600"
              }
              style={{ width: `${percentage}%` }}
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardDescription>Dernières opérations</CardDescription>
          <CardTitle>Historique des ventes</CardTitle>
        </CardHeader>
        <CardContent>
          {(recentSales ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Aucune vente enregistrée.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Code</TableHead>
                    <TableHead>Catégorie</TableHead>
                    <TableHead>Montant</TableHead>
                    <TableHead>Paiement</TableHead>
                    <TableHead>Statut</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(recentSales ?? []).map((sale) => {
                    const tier = Array.isArray(sale.ticket_tiers)
                      ? sale.ticket_tiers[0]
                      : sale.ticket_tiers;

                    return (
                      <TableRow key={sale.id}>
                        <TableCell className="font-mono">
                          {sale.ticket_code}
                        </TableCell>
                        <TableCell>{tier?.name ?? "-"}</TableCell>
                        <TableCell>
                          {Number(tier?.price_usd ?? 0).toFixed(2)} USD
                        </TableCell>
                        <TableCell>
                          {sale.payment_confirmed ? "Confirmé" : "Cash"}
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant={
                              sale.status === "valid"
                                ? "default"
                                : sale.status === "pending"
                                  ? "secondary"
                                  : "outline"
                            }
                          >
                            {sale.status}
                          </Badge>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
