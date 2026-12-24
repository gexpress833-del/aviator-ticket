import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "cn";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireRole } from "@/lib/auth/guards";
import { createAdminClient } from "@/lib/supabase/admin";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";

async function cancelOrRefundTicket(formData: FormData) {
  "use server";

  await requireRole(["admin"]);
  const admin = createAdminClient();
  const ticketId = String(formData.get("ticket_id") ?? "");
  const action = String(formData.get("action") ?? "");
  const reason = String(formData.get("reason") ?? "").trim();

  if (!ticketId || !["cancelled", "refunded"].includes(action)) {
    throw new Error("Action ou billet invalide.");
  }

  if (!reason) {
    throw new Error("Un motif est obligatoire.");
  }

  const { error } = await admin.rpc("admin_cancel_or_refund_ticket", {
    p_ticket_id: ticketId,
    p_action: action,
    p_reason: reason,
  });

  if (error) {
    throw new Error(`Impossible de modifier le billet : ${error.message}`);
  }

  revalidatePath("/admin");
  redirect("/admin");
}

type AdminPageProps = {
  searchParams: Promise<{
    event?: string;
    status?: string;
  }>;
};

export default async function AdminPage({ searchParams }: AdminPageProps) {
  await requireRole(["admin"]);
  const admin = createAdminClient();
  const { event: eventFilter, status: statusFilter } = await searchParams;

  const { data: events } = await admin
    .from("events")
    .select("id, name")
    .order("starts_at", { ascending: true, nullsFirst: false });

  let ticketsQuery = admin
    .from("tickets")
    .select(
      "id, event_id, tier_id, seller_id, ticket_code, status, payment_confirmed, buyer_name, buyer_phone, used_at, created_at, ticket_tiers(name, price_usd), events(name)",
    )
    .order("created_at", { ascending: false });

  if (eventFilter) {
    ticketsQuery = ticketsQuery.eq("event_id", eventFilter);
  }

  if (statusFilter) {
    ticketsQuery = ticketsQuery.eq("status", statusFilter);
  }

  const { data: tickets } = await ticketsQuery;
  const ticketList = tickets ?? [];

  let tiersQuery = admin
    .from("ticket_tiers")
    .select("id, event_id, name, total_quota, sold_count, price_usd");

  if (eventFilter) {
    tiersQuery = tiersQuery.eq("event_id", eventFilter);
  }

  const { data: tiers } = await tiersQuery;
  const tierList = tiers ?? [];

  const { data: sellers } = await admin
    .from("profiles")
    .select("points_balance, unsettled_cash")
    .eq("role", "vendeur");

  const { data: pointRows } = await admin
    .from("point_transactions")
    .select("type, points");

  const totalSales = ticketList
    .filter((ticket) => ticket.status !== "cancelled" && ticket.status !== "refunded")
    .reduce((total, ticket) => {
      const tier = Array.isArray(ticket.ticket_tiers)
        ? ticket.ticket_tiers[0]
        : ticket.ticket_tiers;
      return total + Number(tier?.price_usd ?? 0);
    }, 0);

  const onlineSales = ticketList
    .filter((ticket) =>
      ticket.seller_id === null
      && ticket.status !== "cancelled"
      && ticket.status !== "refunded",
    )
    .reduce((total, ticket) => {
      const tier = Array.isArray(ticket.ticket_tiers)
        ? ticket.ticket_tiers[0]
        : ticket.ticket_tiers;
      return total + Number(tier?.price_usd ?? 0);
    }, 0);
  const physicalCashSales = totalSales - onlineSales;

  const soldCount = ticketList.filter(
    (ticket) => !["cancelled", "refunded"].includes(ticket.status),
  ).length;
  const remainingCount = tierList.reduce(
    (total, tier) => total + Math.max(tier.total_quota - tier.sold_count, 0),
    0,
  );
  const usedCount = ticketList.filter(
    (ticket) => ticket.status === "used",
  ).length;
  const entryRate = soldCount > 0
    ? Math.round((usedCount / soldCount) * 100)
    : 0;

  const totalUnsettledCash = (sellers ?? []).reduce(
    (total, seller) => total + Number(seller.unsettled_cash ?? 0),
    0,
  );
  const availablePoints = (sellers ?? []).reduce(
    (total, seller) => total + Number(seller.points_balance ?? 0),
    0,
  );
  const paidPoints = (pointRows ?? [])
    .filter((row) => row.type === "payout")
    .reduce(
      (total, row) => total + Math.abs(Number(row.points)),
      0,
    );

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-red-700">Pilotage</p>
          <h1 className="text-3xl font-bold">Tableau de bord</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <a
            href="/admin/users"
            className={cn(buttonVariants({ variant: "outline" }))}
          >
            Gérer les utilisateurs
          </a>
          <a
            href="/api/admin/exports/tickets"
            className={cn(buttonVariants({ variant: "outline" }))}
          >
            Export PDF billets
          </a>
          <a
            href="/api/admin/exports/sellers"
            className={cn(buttonVariants({ variant: "outline" }))}
          >
            Export PDF vendeurs
          </a>
        </div>
      </div>

      <form className="flex flex-wrap gap-3" method="get">
        <select
          name="event"
          defaultValue={eventFilter ?? ""}
          className="h-9 rounded-lg border border-input bg-transparent px-3 text-sm"
        >
          <option value="">Tous les événements</option>
          {(events ?? []).map((event) => (
            <option key={event.id} value={event.id}>
              {event.name}
            </option>
          ))}
        </select>
        <select
          name="status"
          defaultValue={statusFilter ?? ""}
          className="h-9 rounded-lg border border-input bg-transparent px-3 text-sm"
        >
          <option value="">Tous les statuts</option>
          <option value="pending">Pending</option>
          <option value="valid">Valid</option>
          <option value="used">Used</option>
          <option value="cancelled">Cancelled</option>
          <option value="refunded">Refunded</option>
        </select>
        <button
          type="submit"
          className={cn(buttonVariants({ variant: "default" }))}
        >
          Filtrer
        </button>
      </form>

      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader>
            <CardDescription>Chiffre d&apos;affaires total</CardDescription>
            <CardTitle>{totalSales.toFixed(2)} USD</CardTitle>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground">
            En ligne : {onlineSales.toFixed(2)} USD · Cash/physique : {physicalCashSales.toFixed(2)} USD
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardDescription>Billets vendus / restants</CardDescription>
            <CardTitle>{soldCount} / {remainingCount}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader>
            <CardDescription>Taux d&apos;entrée</CardDescription>
            <CardTitle>{entryRate}%</CardTitle>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground">
            {usedCount} billet(s) scanné(s)
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardDescription>Cash non reversé</CardDescription>
            <CardTitle>{totalUnsettledCash.toFixed(2)} USD</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader>
            <CardDescription>Points disponibles</CardDescription>
            <CardTitle>{availablePoints.toFixed(2)} pts</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader>
            <CardDescription>Points payés</CardDescription>
            <CardTitle>{paidPoints.toFixed(2)} pts</CardTitle>
          </CardHeader>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardDescription>Répartition par catégorie</CardDescription>
          <CardTitle>Billets vendus et restants</CardTitle>
        </CardHeader>
        <CardContent>
          {tierList.length === 0 ? (
            <p className="text-sm text-muted-foreground">Aucune catégorie.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Catégorie</TableHead>
                  <TableHead>Vendues</TableHead>
                  <TableHead>Restantes</TableHead>
                  <TableHead>Quota</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {tierList.map((tier) => (
                  <TableRow key={tier.id}>
                    <TableCell>{tier.name}</TableCell>
                    <TableCell>{tier.sold_count}</TableCell>
                    <TableCell>
                      {Math.max(tier.total_quota - tier.sold_count, 0)}
                    </TableCell>
                    <TableCell>{tier.total_quota}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardDescription>Gestion opérationnelle</CardDescription>
          <CardTitle>Billets</CardTitle>
        </CardHeader>
        <CardContent>
          {ticketList.length === 0 ? (
            <p className="text-sm text-muted-foreground">Aucun billet trouvé.</p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Code</TableHead>
                    <TableHead>Événement</TableHead>
                    <TableHead>Catégorie</TableHead>
                    <TableHead>Acheteur</TableHead>
                    <TableHead>Statut</TableHead>
                    <TableHead>Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {ticketList.map((ticket) => {
                    const tier = Array.isArray(ticket.ticket_tiers)
                      ? ticket.ticket_tiers[0]
                      : ticket.ticket_tiers;
                    const event = Array.isArray(ticket.events)
                      ? ticket.events[0]
                      : ticket.events;
                    const canChange = !["cancelled", "refunded", "used"].includes(
                      ticket.status,
                    );

                    return (
                      <TableRow key={ticket.id}>
                        <TableCell className="font-mono">
                          {ticket.ticket_code}
                        </TableCell>
                        <TableCell>{event?.name ?? "-"}</TableCell>
                        <TableCell>{tier?.name ?? "-"}</TableCell>
                        <TableCell>{ticket.buyer_name ?? "-"}</TableCell>
                        <TableCell>
                          <Badge
                            variant={
                              ticket.status === "valid"
                                ? "default"
                                : ticket.status === "used"
                                  ? "secondary"
                                  : ticket.status === "pending"
                                    ? "outline"
                                    : "destructive"
                            }
                          >
                            {ticket.status}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          {canChange ? (
                            <details>
                              <summary className="cursor-pointer text-sm">
                                Modifier
                              </summary>
                              <form
                                action={cancelOrRefundTicket}
                                className="mt-2 grid min-w-56 gap-2"
                              >
                                <input type="hidden" name="ticket_id" value={ticket.id} />
                                <select
                                  name="action"
                                  className="h-8 rounded-lg border px-2 text-sm"
                                  defaultValue="cancelled"
                                >
                                  <option value="cancelled">Annuler</option>
                                  <option value="refunded">Rembourser</option>
                                </select>
                                <input
                                  name="reason"
                                  required
                                  placeholder="Motif obligatoire"
                                  className="h-8 rounded-lg border px-2 text-sm"
                                />
                                <button
                                  type="submit"
                                  className={cn(
                                    buttonVariants({ size: "sm", variant: "destructive" }),
                                  )}
                                >
                                  Confirmer
                                </button>
                              </form>
                            </details>
                          ) : (
                            "-"
                          )}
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
