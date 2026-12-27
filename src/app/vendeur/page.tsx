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
import { initiateSellerPayment } from "./actions";
import {
  SellerPaymentActivity,
  type SellerPaymentAttempt,
} from "@/components/seller/seller-payment-activity";

export const instant = false;

type SellerPageProps = {
  searchParams: Promise<{ error?: string }>;
};

export default async function SellerPage({ searchParams }: SellerPageProps) {
  const { profile, supabase } = await requireRole(["vendeur", "admin"]);
  const { error: pageError } = await searchParams;
  const configuredPaymentMode = process.env.PAYMENT_MODE?.trim().toLowerCase();
  const { data: inventory, error } = await supabase
    .from("seller_allocation_inventory")
    .select("*")
    .eq("seller_id", profile.id)
    .order("event_name")
    .order("tier_name");

  if (error) {
    throw new Error(`Impossible de charger le stock vendeur : ${error.message}`);
  }

  const { data: attempts, error: attemptsError } = await supabase
    .from("payment_attempts")
    .select(
      "id, reference, status, amount_usd, ticket_id, buyer_name, buyer_phone, created_at",
    )
    .eq("seller_id", profile.id)
    .eq("provider", "mock")
    .order("created_at", { ascending: false })
    .limit(30);

  if (attemptsError) {
    throw new Error(`Impossible de charger les paiements : ${attemptsError.message}`);
  }

  const { data: pointTransactions, error: pointsError } = await supabase
    .from("point_transactions")
    .select("id, type, points, balance_after, debt_after, reason, created_at, ticket_id")
    .eq("seller_id", profile.id)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(50);

  if (pointsError) {
    throw new Error(`Impossible de charger le grand livre : ${pointsError.message}`);
  }

  const allocations = inventory ?? [];
  const pointsBalance = Number(pointTransactions?.[0]?.balance_after ?? 0);
  const pointsDebt = Number(pointTransactions?.[0]?.debt_after ?? 0);
  const availableAllocations = allocations.filter(
    (allocation) => Number(allocation.remaining_quantity) > 0,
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

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-6">
        {[
          { label: "Billets attribués", value: totals.allocated },
          { label: "Billets activés", value: totals.activated },
          { label: "Paiements en attente", value: totals.pending },
          { label: "Stock restant", value: totals.remaining },
          {
            label: "Points disponibles",
            value: pointsBalance.toFixed(2),
          },
          {
            label: "Dette de points",
            value: pointsDebt.toFixed(2),
          },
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
                        <div className="mt-1 text-xs text-zinc-500">
                          {Number(allocation.price_usd).toFixed(2)} USD
                        </div>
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
            {configuredPaymentMode && configuredPaymentMode !== "mock" ? (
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
                        {allocation.event_name} · {allocation.tier_name} ·{" "}
                        {Number(allocation.price_usd).toFixed(2)} USD ·{" "}
                        {allocation.remaining_quantity} restant(s)
                      </option>
                    ))}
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

      <Card className="overflow-hidden rounded-3xl border-zinc-200">
        <CardHeader className="border-b border-zinc-100">
          <CardDescription>Historique comptable</CardDescription>
          <CardTitle>Grand livre des points</CardTitle>
          <p className="text-sm leading-6 text-zinc-500">
            Les débits liés aux annulations restent visibles. Une dette éventuelle
            est compensée par les points futurs avant tout versement.
          </p>
        </CardHeader>
        <CardContent className="p-0">
          {(pointTransactions ?? []).length === 0 ? (
            <p className="p-5 text-sm text-zinc-500">
              Aucune écriture de points pour le moment.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-left text-sm">
                <thead className="bg-zinc-50 text-xs font-semibold uppercase tracking-wide text-zinc-500">
                  <tr>
                    <th className="px-5 py-3">Date</th>
                    <th className="px-5 py-3">Type</th>
                    <th className="px-5 py-3">Variation</th>
                    <th className="px-5 py-3">Solde après</th>
                    <th className="px-5 py-3">Dette après</th>
                    <th className="px-5 py-3">Motif / référence</th>
                  </tr>
                </thead>
                <tbody>
                  {(pointTransactions ?? []).map((transaction) => (
                    <tr key={transaction.id} className="border-t border-zinc-100">
                      <td className="whitespace-nowrap px-5 py-3 text-zinc-500">
                        {new Date(transaction.created_at).toLocaleString("fr-FR")}
                      </td>
                      <td className="px-5 py-3 font-medium">
                        {transaction.type}
                      </td>
                      <td
                        className={`px-5 py-3 font-semibold ${
                          Number(transaction.points) < 0
                            ? "text-red-700"
                            : "text-emerald-700"
                        }`}
                      >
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
                            Billet {transaction.ticket_id}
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
