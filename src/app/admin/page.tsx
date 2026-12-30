import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import Link from "next/link";
import {
  CircleDollarSign,
  Download,
  Filter,
  ScanLine,
  Ticket,
  Users,
} from "lucide-react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { requireRole } from "@/lib/auth/guards";
import { createAdminClient } from "@/lib/supabase/admin";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import {
  formatMinorUnits,
  formatWalletAmount,
  parseMoneyToMinorUnits,
  type WalletCurrency,
} from "@/lib/wallets/format-money";
import { PendingNativeButton } from "@/components/ui/pending-native-button";
import { EntryCountPanel } from "@/components/admin/entry-count-panel";
import { readEventEntryCount } from "@/lib/entries/entry-count";

async function cancelTicket(formData: FormData) {
  "use server";

  const { supabase } = await requireRole(["admin"]);
  const ticketId = String(formData.get("ticket_id") ?? "");
  const reason = String(formData.get("reason") ?? "").trim();

  if (!ticketId) {
    throw new Error("Billet invalide.");
  }

  if (!reason) {
    throw new Error("Un motif est obligatoire.");
  }

  const { error } = await supabase.rpc("admin_cancel_ticket", {
    p_ticket_id: ticketId,
    p_reason: reason,
  });

  if (error) {
    throw new Error(`Impossible d'annuler le billet : ${error.message}`);
  }

  revalidatePath("/admin");
  redirect("/admin");
}

async function resolveRefundRequest(formData: FormData) {
  "use server";

  const { supabase } = await requireRole(["admin"]);
  const requestId = String(formData.get("request_id") ?? "");
  const action = String(formData.get("action") ?? "");
  const reason = String(formData.get("reason") ?? "").trim();

  if (!requestId || !["approved", "rejected"].includes(action) || !reason) {
    throw new Error("Décision, demande et motif de remboursement requis.");
  }

  const { error } = await supabase.rpc(
    "admin_resolve_ticket_refund_request",
    {
      p_request_id: requestId,
      p_action: action,
      p_reason: reason,
    },
  );

  if (error) {
    throw new Error(`Impossible de traiter la demande : ${error.message}`);
  }

  revalidatePath("/admin");
  redirect("/admin");
}

async function confirmManualRefund(formData: FormData) {
  "use server";

  const { supabase } = await requireRole(["admin"]);
  const requestId = String(formData.get("request_id") ?? "");
  const providerReference = String(
    formData.get("provider_reference") ?? "",
  ).trim();
  const evidence = String(formData.get("evidence") ?? "").trim();

  if (
    !requestId
    || !providerReference
    || providerReference.length > 120
    || !evidence
    || evidence.length > 2000
  ) {
    throw new Error("Référence et preuve du remboursement manuel requises.");
  }

  const { error } = await supabase.rpc(
    "admin_confirm_manual_ticket_refund",
    {
      p_request_id: requestId,
      p_provider_reference: providerReference,
      p_evidence: evidence,
    },
  );

  if (error) {
    throw new Error(`Impossible d'enregistrer le remboursement : ${error.message}`);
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
  const { supabase: authClient } = await requireRole(["admin"]);
  const admin = createAdminClient();
  const { event: eventFilter, status: statusFilter } = await searchParams;

  const { data: events } = await admin
    .from("events")
    .select("id, name")
    .order("starts_at", { ascending: true, nullsFirst: false });

  const initialEntryCounts = await Promise.all((events ?? []).map(async (event) => {
    try {
      const count = await readEventEntryCount(authClient, event.id);
      return {
        event_id: event.id,
        event_name: event.name,
        checked_in_count: count.checked_in_count,
      };
    } catch (error) {
      console.error("[admin] Entry count lookup failed", event.id, error);
      return {
        event_id: event.id,
        event_name: event.name,
        checked_in_count: null,
      };
    }
  }));

  const { data: lateSuccesses, error: lateSuccessesError } = await admin
    .from("payment_attempts")
    .select(
      "reference, order_number, late_success_provider_reference, late_success_at, total_price, currency, status, buyer_name, ticket_id",
    )
    .not("late_success_at", "is", null)
    .order("late_success_at", { ascending: false })
    .limit(20);

  if (lateSuccessesError) {
    throw new Error(
      `Impossible de charger les paiements à réconcilier : ${lateSuccessesError.message}`,
    );
  }

  const { data: refundRequests, error: refundRequestsError } = await admin
    .from("ticket_refund_requests")
    .select(
      "id, ticket_id, payment_attempt_id, status, reason, created_at, tickets(ticket_code, buyer_name), payment_attempts(reference, total_price, currency)",
    )
    .in("status", ["requested", "approved"])
    .order("created_at", { ascending: false })
    .limit(30);

  if (refundRequestsError) {
    throw new Error(
      `Impossible de charger les demandes de remboursement : ${refundRequestsError.message}`,
    );
  }

  let ticketsQuery = admin
    .from("tickets")
    .select(
      "id, event_id, tier_id, seller_id, ticket_code, status, payment_confirmed, buyer_name, buyer_phone, used_at, created_at, currency, total_price, ticket_tiers(name), events(name)",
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
    .select("id, event_id, name, total_quota, sold_count");

  if (eventFilter) {
    tiersQuery = tiersQuery.eq("event_id", eventFilter);
  }

  const { data: tiers } = await tiersQuery;
  const tierList = tiers ?? [];

  const confirmedSales = ticketList.filter(
    (ticket) =>
      ticket.payment_confirmed
      && ["valid", "used"].includes(ticket.status)
      && (ticket.currency === "USD" || ticket.currency === "CDF"),
  );
  const totalSales = (currency: WalletCurrency) =>
    confirmedSales
      .filter((ticket) => ticket.currency === currency)
      .reduce(
        (total, ticket) => total + parseMoneyToMinorUnits(ticket.total_price),
        BigInt(0),
      );
  const onlineSales = (currency: WalletCurrency) =>
    confirmedSales
      .filter(
        (ticket) =>
          ticket.seller_id === null
          && ticket.currency === currency,
      )
      .reduce(
        (total, ticket) => total + parseMoneyToMinorUnits(ticket.total_price),
        BigInt(0),
      );
  const sellerChannelSales = (currency: WalletCurrency) =>
    confirmedSales
      .filter(
        (ticket) =>
          ticket.seller_id !== null
          && ticket.currency === currency,
      )
      .reduce(
        (total, ticket) => total + parseMoneyToMinorUnits(ticket.total_price),
        BigInt(0),
      );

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
  const ticketCapacity = soldCount + remainingCount;
  const salesPercentage = ticketCapacity > 0
    ? Math.round((soldCount / ticketCapacity) * 100)
    : 0;

  const metrics = [
    {
      label: "Ventes confirmées USD",
      value: formatMinorUnits(totalSales("USD"), "USD"),
      detail: `En ligne : ${formatMinorUnits(onlineSales("USD"), "USD")} · Vendeurs : ${formatMinorUnits(sellerChannelSales("USD"), "USD")}`,
      Icon: CircleDollarSign,
      iconStyle: "bg-amber-100 text-amber-800",
    },
    {
      label: "Ventes confirmées CDF",
      value: formatMinorUnits(totalSales("CDF"), "CDF"),
      detail: `En ligne : ${formatMinorUnits(onlineSales("CDF"), "CDF")} · Vendeurs : ${formatMinorUnits(sellerChannelSales("CDF"), "CDF")}`,
      Icon: CircleDollarSign,
      iconStyle: "bg-amber-100 text-amber-800",
    },
    {
      label: "Billets vendus",
      value: String(soldCount),
      detail: `${remainingCount} places restantes`,
      Icon: Ticket,
      iconStyle: "bg-sky-100 text-sky-800",
      progress: true,
    },
    {
      label: "Taux d’entrée",
      value: `${entryRate}%`,
      detail: `${usedCount} billet${usedCount > 1 ? "s" : ""} scanné${usedCount > 1 ? "s" : ""}`,
      Icon: ScanLine,
      iconStyle: "bg-emerald-100 text-emerald-800",
    },
  ];

  const statusLabels: Record<string, string> = {
    pending: "En attente",
    valid: "Valide",
    used: "Utilisé",
    cancelled: "Annulé",
    refunded: "Remboursement confirmé",
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
      <section className="relative isolate overflow-hidden rounded-[2rem] bg-gradient-to-br from-[#171511] via-[#211814] to-[#5a211a] p-6 text-white shadow-xl shadow-zinc-900/10 sm:p-8">
        <div
          aria-hidden="true"
          className="absolute -right-20 -top-28 size-80 rounded-full border border-white/10 bg-white/[0.04]"
        />
        <div
          aria-hidden="true"
          className="absolute -bottom-40 right-1/3 size-80 rounded-full bg-amber-400/10 blur-3xl"
        />
        <div className="relative flex flex-col gap-6 xl:flex-row xl:items-end xl:justify-between">
          <div>
            <p className="inline-flex items-center gap-2 rounded-full border border-amber-200/20 bg-white/[0.06] px-3 py-1.5 text-xs font-bold uppercase tracking-[0.16em] text-amber-200">
              <span className="size-1.5 rounded-full bg-amber-300" />
              Pilotage administratif
            </p>
            <h1 className="mt-4 text-3xl font-black tracking-[-0.045em] sm:text-4xl">
              Tableau de bord
            </h1>
            <p className="mt-2 max-w-xl text-sm leading-6 text-zinc-300">
              Suivez les ventes, les entrées et l&apos;activité de vos événements.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              href="/admin/users"
              className="inline-flex h-10 items-center gap-2 rounded-xl bg-amber-300 px-4 text-sm font-bold text-zinc-950 shadow-lg shadow-black/10 transition hover:bg-amber-200 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-amber-200"
            >
              <Users aria-hidden="true" className="size-4" />
              Gérer les utilisateurs
            </Link>
            <a
              href="/api/admin/exports/tickets"
              className="inline-flex h-10 items-center gap-2 rounded-xl border border-white/15 bg-white/[0.06] px-4 text-sm font-semibold text-white transition hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white"
            >
              <Download aria-hidden="true" className="size-4" />
              Export billets
            </a>
            <a
              href="/api/admin/exports/sellers"
              className="inline-flex h-10 items-center gap-2 rounded-xl border border-white/15 bg-white/[0.06] px-4 text-sm font-semibold text-white transition hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white"
            >
              <Download aria-hidden="true" className="size-4" />
              Export vendeurs
            </a>
          </div>
        </div>
      </section>

      <EntryCountPanel initialCounts={initialEntryCounts} />

      <Card className="rounded-2xl border-zinc-200/80 bg-white shadow-sm">
        <CardContent className="p-4 sm:p-5">
          <form
            className="grid gap-4 sm:grid-cols-2 xl:grid-cols-[1fr_1fr_auto]"
            method="get"
          >
            <label className="grid gap-2 text-sm font-semibold text-zinc-700">
              Événement
              <select
                id="event-filter"
                name="event"
                defaultValue={eventFilter ?? ""}
                className="h-11 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-sm font-normal text-zinc-900 outline-none transition focus:border-amber-500 focus:ring-3 focus:ring-amber-500/15"
              >
                <option value="">Tous les événements</option>
                {(events ?? []).map((event) => (
                  <option key={event.id} value={event.id}>
                    {event.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-2 text-sm font-semibold text-zinc-700">
              Statut du billet
              <select
                id="status-filter"
                name="status"
                defaultValue={statusFilter ?? ""}
                className="h-11 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-sm font-normal text-zinc-900 outline-none transition focus:border-amber-500 focus:ring-3 focus:ring-amber-500/15"
              >
                <option value="">Tous les statuts</option>
                <option value="pending">En attente</option>
                <option value="valid">Valide</option>
                <option value="used">Utilisé</option>
                <option value="cancelled">Annulé</option>
                <option value="refunded">Remboursé</option>
              </select>
            </label>
            <PendingNativeButton
              type="submit"
              className="inline-flex h-11 items-center justify-center gap-2 self-end rounded-xl bg-zinc-950 px-5 text-sm font-semibold text-white transition hover:bg-zinc-800 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-zinc-950"
            >
              <Filter aria-hidden="true" className="size-4" />
              Filtrer
            </PendingNativeButton>
          </form>
        </CardContent>
      </Card>

      {lateSuccesses && lateSuccesses.length > 0 ? (
        <Card className="rounded-2xl border-amber-300 bg-amber-50/70">
          <CardHeader>
            <CardDescription className="text-amber-900">
              Action administrative requise
            </CardDescription>
            <CardTitle className="text-amber-950">
              Paiements confirmés après clôture
            </CardTitle>
            <p className="text-sm leading-6 text-amber-900">
              Un succès est arrivé après expiration, échec ou annulation.
              Aucun billet n&apos;a été activé. Vérifiez le stock avant toute
              réactivation ou traitez le remboursement manuellement.
            </p>
          </CardHeader>
          <CardContent className="space-y-3">
            {lateSuccesses.map((payment) => (
              <div
                key={`${payment.reference}-${payment.late_success_at}`}
                className="grid gap-2 rounded-xl border border-amber-200 bg-white p-4 text-sm sm:grid-cols-2"
              >
                <p>
                  <span className="text-muted-foreground">Client :</span>{" "}
                  {payment.buyer_name ?? "Non renseigné"}
                </p>
                <p>
                  <span className="text-muted-foreground">État réservé :</span>{" "}
                  {statusLabels[payment.status] ?? payment.status}
                </p>
                <p className="font-mono text-xs">
                  Référence : {payment.reference}
                </p>
                <p className="font-mono text-xs">
                  Transaction tardive :{" "}
                  {payment.late_success_provider_reference}
                </p>
                <p>
                  Montant : {formatWalletAmount(payment.total_price, payment.currency)}
                </p>
                <p>
                  Reçue le :{" "}
                  {new Date(payment.late_success_at).toLocaleString("fr-FR")}
                </p>
                <p className="font-mono text-xs sm:col-span-2">
                  Commande : {payment.order_number ?? "-"} · Billet :{" "}
                  {payment.ticket_id ?? "-"}
                </p>
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}

      {refundRequests && refundRequests.length > 0 ? (
        <Card className="rounded-2xl border-sky-200 bg-sky-50/60">
          <CardHeader>
            <CardDescription className="text-sky-900">
              Requêtes des acheteurs
            </CardDescription>
            <CardTitle className="text-sky-950">
              Demandes de remboursement
            </CardTitle>
            <p className="text-sm leading-6 text-sky-900">
              L&apos;approbation autorise le traitement, mais ne prouve pas le
              remboursement. Ici, seul un remboursement manuel effectivement
              exécuté et documenté peut être confirmé. Aucun remboursement
              FlexPay n&apos;est simulé.
            </p>
          </CardHeader>
          <CardContent className="space-y-3">
            {refundRequests.map((request) => {
              const ticket = Array.isArray(request.tickets)
                ? request.tickets[0]
                : request.tickets;
              const payment = Array.isArray(request.payment_attempts)
                ? request.payment_attempts[0]
                : request.payment_attempts;

              return (
                <div
                  key={request.id}
                  className="grid gap-3 rounded-xl border border-sky-200 bg-white p-4 text-sm md:grid-cols-[1fr_auto]"
                >
                  <div className="space-y-1">
                    <p className="font-semibold text-zinc-900">
                      {ticket?.buyer_name ?? "Acheteur"} ·{" "}
                      {ticket?.ticket_code ?? request.ticket_id}
                    </p>
                    <p className="text-zinc-600">{request.reason}</p>
                    <p className="font-mono text-xs text-zinc-500">
                      Paiement {payment?.reference ?? request.payment_attempt_id}
                      {" · "}
                      {payment
                        ? formatWalletAmount(payment.total_price, payment.currency)
                        : "—"}
                    </p>
                    <Badge variant="outline">
                      {request.status === "approved"
                        ? "Approuvé · en attente de preuve"
                        : "À examiner"}
                    </Badge>
                  </div>
                  {request.status === "requested" ? (
                    <form
                      action={resolveRefundRequest}
                      className="grid content-start gap-2 sm:min-w-64"
                    >
                      <input
                        type="hidden"
                        name="request_id"
                        value={request.id}
                      />
                      <select
                        name="action"
                        defaultValue="approved"
                        className="h-10 rounded-lg border border-zinc-200 bg-white px-3 text-sm"
                      >
                        <option value="approved">Approuver la demande</option>
                        <option value="rejected">Refuser la demande</option>
                      </select>
                      <input
                        name="reason"
                        required
                        maxLength={1000}
                        placeholder="Motif de la décision"
                        className="h-10 rounded-lg border border-zinc-200 px-3 text-sm"
                      />
                      <PendingNativeButton
                        type="submit"
                        className="h-10 rounded-lg bg-zinc-950 px-3 text-sm font-semibold text-white"
                      >
                        Enregistrer la décision
                      </PendingNativeButton>
                    </form>
                  ) : (
                    <form
                      action={confirmManualRefund}
                      className="grid content-start gap-2 sm:min-w-64"
                    >
                      <input
                        type="hidden"
                        name="request_id"
                        value={request.id}
                      />
                      <input
                        name="provider_reference"
                        required
                        maxLength={120}
                        placeholder="Référence du transfert manuel"
                        className="h-10 rounded-lg border border-zinc-200 px-3 text-sm"
                      />
                      <textarea
                        name="evidence"
                        required
                        maxLength={2000}
                        rows={3}
                        placeholder="Preuve vérifiée / détails de confirmation"
                        className="rounded-lg border border-zinc-200 p-3 text-sm"
                      />
                      <PendingNativeButton
                        type="submit"
                        className="h-10 rounded-lg bg-emerald-700 px-3 text-sm font-semibold text-white"
                      >
                        Confirmer le remboursement manuel
                      </PendingNativeButton>
                    </form>
                  )}
                </div>
              );
            })}
          </CardContent>
        </Card>
      ) : null}

      <section
        aria-label="Indicateurs de l’activité"
        className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3"
      >
        {metrics.map(({ Icon, iconStyle, label, value, detail, progress }) => (
          <article
            key={label}
            className="rounded-2xl border border-zinc-200/80 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
          >
            <div className="flex items-start justify-between gap-3">
              <p className="pt-1 text-sm font-semibold text-zinc-600">{label}</p>
              <span
                className={`flex size-11 shrink-0 items-center justify-center rounded-2xl ${iconStyle}`}
              >
                <Icon aria-hidden="true" className="size-5" />
              </span>
            </div>
            <p className="mt-3 text-3xl font-black tracking-tight text-zinc-950">
              {value}
            </p>
            {progress ? (
              <div className="mt-3">
                <div className="flex items-center justify-between gap-3 text-xs text-zinc-500">
                  <span>{detail}</span>
                  <span className="font-bold text-zinc-700">
                    {salesPercentage}%
                  </span>
                </div>
                <div
                  className="mt-2 h-2 overflow-hidden rounded-full bg-zinc-100"
                  role="progressbar"
                  aria-label="Progression des billets vendus"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={salesPercentage}
                  aria-valuetext={`${salesPercentage}% des billets vendus`}
                >
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-amber-400 to-red-600 transition-[width]"
                    style={{ width: `${salesPercentage}%` }}
                  />
                </div>
              </div>
            ) : (
              <p className="mt-2 min-h-10 text-sm leading-5 text-zinc-500">
                {detail}
              </p>
            )}
          </article>
        ))}
      </section>

      <Card className="overflow-hidden rounded-3xl border-zinc-200/80 bg-white shadow-sm">
        <CardHeader className="border-b border-zinc-100 px-5 py-5 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardDescription>Inventaire des billets</CardDescription>
              <CardTitle className="mt-1 text-xl font-bold">
                Répartition par catégorie
              </CardTitle>
            </div>
            <Badge variant="outline">
              {tierList.length} catégorie{tierList.length > 1 ? "s" : ""}
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {tierList.length === 0 ? (
            <p className="p-6 text-sm text-zinc-500">
              Aucune catégorie pour les filtres sélectionnés.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="bg-zinc-50/80 hover:bg-zinc-50/80">
                    <TableHead className="pl-6">Catégorie</TableHead>
                    <TableHead>Vendus</TableHead>
                    <TableHead>Restantes</TableHead>
                    <TableHead className="pr-6">Quota</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {tierList.map((tier) => {
                    const quota = Number(tier.total_quota);
                    const sold = Number(tier.sold_count);
                    const remaining = Math.max(quota - sold, 0);
                    const percentage = quota > 0
                      ? Math.min(Math.round((sold / quota) * 100), 100)
                      : 0;

                    return (
                      <TableRow key={tier.id} className="hover:bg-amber-50/40">
                        <TableCell className="pl-6 font-semibold text-zinc-800">
                          {tier.name}
                        </TableCell>
                        <TableCell className="min-w-44">
                          <div className="flex items-center gap-3">
                            <span className="min-w-6 font-semibold text-zinc-800">
                              {sold}
                            </span>
                            <div
                              className="h-1.5 min-w-16 flex-1 overflow-hidden rounded-full bg-zinc-100"
                              role="progressbar"
                              aria-label={`Billets vendus pour ${tier.name}`}
                              aria-valuemin={0}
                              aria-valuemax={quota}
                              aria-valuenow={sold}
                            >
                              <div
                                className="h-full rounded-full bg-amber-500"
                                style={{ width: `${percentage}%` }}
                              />
                            </div>
                          </div>
                        </TableCell>
                        <TableCell>{remaining}</TableCell>
                        <TableCell className="pr-6 font-medium">
                          {quota}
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

      <Card className="overflow-hidden rounded-3xl border-zinc-200/80 bg-white shadow-sm">
        <CardHeader className="border-b border-zinc-100 px-5 py-5 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardDescription>Suivi des réservations</CardDescription>
              <CardTitle className="mt-1 text-xl font-bold">
                Billets récents
              </CardTitle>
            </div>
            <Badge variant="outline">
              {ticketList.length} billet{ticketList.length > 1 ? "s" : ""}
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {ticketList.length === 0 ? (
            <p className="p-6 text-sm text-zinc-500">
              Aucun billet trouvé pour les filtres sélectionnés.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="bg-zinc-50/80 hover:bg-zinc-50/80">
                    <TableHead className="pl-6">Code</TableHead>
                    <TableHead>Événement</TableHead>
                    <TableHead>Catégorie</TableHead>
                    <TableHead>Montant payé</TableHead>
                    <TableHead>Acheteur</TableHead>
                    <TableHead>Statut</TableHead>
                    <TableHead className="pr-6">Action</TableHead>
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
                      <TableRow key={ticket.id} className="hover:bg-amber-50/40">
                        <TableCell className="whitespace-nowrap pl-6 font-mono text-xs font-semibold text-zinc-700">
                          {ticket.ticket_code}
                        </TableCell>
                        <TableCell className="font-medium text-zinc-800">
                          {event?.name ?? "-"}
                        </TableCell>
                        <TableCell>{tier?.name ?? "-"}</TableCell>
                        <TableCell>
                          {ticket.payment_confirmed
                            ? formatWalletAmount(ticket.total_price, ticket.currency)
                            : "—"}
                        </TableCell>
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
                            {statusLabels[ticket.status] ?? ticket.status}
                          </Badge>
                        </TableCell>
                        <TableCell className="pr-6">
                          {canChange ? (
                            <details className="relative">
                              <summary className="inline-flex cursor-pointer list-none rounded-lg border border-zinc-200 px-3 py-1.5 text-xs font-semibold text-zinc-700 transition hover:bg-zinc-50">
                                Gérer
                              </summary>
                              <form
                                action={cancelTicket}
                                className="absolute right-0 z-20 mt-2 grid min-w-56 gap-2 rounded-xl border border-zinc-200 bg-white p-3 shadow-xl"
                              >
                                <input type="hidden" name="ticket_id" value={ticket.id} />
                                <input
                                  name="reason"
                                  required
                                  placeholder="Motif obligatoire"
                                  className="h-9 rounded-lg border border-zinc-200 px-3 text-sm"
                                />
                                <PendingNativeButton
                                  type="submit"
                                  className="h-9 rounded-lg bg-red-700 px-3 text-sm font-semibold text-white transition hover:bg-red-800"
                                >
                                  Annuler le billet
                                </PendingNativeButton>
                              </form>
                            </details>
                          ) : (
                            <span className="text-zinc-400">—</span>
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
