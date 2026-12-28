import { notFound, redirect } from "next/navigation";
import { revalidatePath } from "next/cache";

import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { TicketActions } from "@/components/tickets/ticket-actions";
import { createAdminClient } from "@/lib/supabase/admin";
import { hasConfirmedPaymentForTicket } from "@/lib/payments/ticket-activation";
import {
  formatWalletAmount,
  isWalletCurrency,
} from "@/lib/wallets/format-money";
import { PendingNativeButton } from "@/components/ui/pending-native-button";

export const instant = false;

const ticketStatusLabels: Record<string, string> = {
  valid: "Valide",
  used: "Utilisé",
  cancelled: "Annulé",
  refunded: "Remboursement confirmé",
};

async function submitRefundRequest(formData: FormData) {
  "use server";

  const ticketId = String(formData.get("ticket_id") ?? "");
  const token = String(formData.get("token") ?? "");
  const reason = String(formData.get("reason") ?? "").trim();

  if (!ticketId || !token || !reason || reason.length > 1000) {
    throw new Error("Billet, jeton et motif de remboursement requis.");
  }

  const admin = createAdminClient();
  const { error } = await admin.rpc("request_ticket_refund", {
    p_ticket_id: ticketId,
    p_qr_token: token,
    p_reason: reason,
  });

  if (error) {
    throw new Error(`Impossible de demander le remboursement : ${error.message}`);
  }

  revalidatePath(`/tickets/${ticketId}`);
  redirect(
    `/tickets/${ticketId}?token=${encodeURIComponent(token)}&refund=requested`,
  );
}

type TicketPageProps = {
  params: Promise<{ ticketId: string }>;
  searchParams: Promise<{ token?: string }>;
};

export default async function TicketPage({
  params,
  searchParams,
}: TicketPageProps) {
  const { ticketId } = await params;
  const { token } = await searchParams;

  if (!token) {
    notFound();
  }

  const admin = createAdminClient();
  const { data: ticket, error } = await admin
    .from("tickets")
    .select(
      "id, event_id, tier_id, seller_id, ticket_code, qr_token, status, payment_confirmed, buyer_name, buyer_phone, currency, total_price, ticket_tiers(name), events(name, location, starts_at)",
    )
    .eq("id", ticketId)
    .maybeSingle();

  if (error || !ticket) {
    notFound();
  }

  if (ticket.qr_token !== token) {
    notFound();
  }

  const tier = Array.isArray(ticket.ticket_tiers)
    ? ticket.ticket_tiers[0]
    : ticket.ticket_tiers;
  const currency = isWalletCurrency(ticket.currency) ? ticket.currency : null;
  if (
    !tier
    || !currency
    || !["valid", "used", "cancelled", "refunded"].includes(ticket.status)
    || !(await hasConfirmedPaymentForTicket(ticket.id, ticket.total_price, currency))
  ) {
    notFound();
  }

  const [{ data: refundRequest, error: refundRequestError }, {
    data: confirmedRefund,
    error: confirmedRefundError,
  }] = await Promise.all([
    admin
      .from("ticket_refund_requests")
      .select("status")
      .eq("ticket_id", ticket.id)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    admin
      .from("payment_refunds")
      .select("id, provider, provider_reference, confirmed_at")
      .eq("ticket_id", ticket.id)
      .maybeSingle(),
  ]);

  if (refundRequestError || confirmedRefundError) {
    throw new Error(
      `Impossible de charger le suivi du remboursement : ${
        refundRequestError?.message ?? confirmedRefundError?.message
      }`,
    );
  }

  const event = Array.isArray(ticket.events)
    ? ticket.events[0]
    : ticket.events;
  const sellerTicket = ticket.seller_id !== null;
  const ticketActive = ["valid", "used"].includes(ticket.status);
  const canRequestRefund = ["valid", "cancelled"].includes(ticket.status)
    && !confirmedRefund
    && !["requested", "approved", "completed"].includes(
      refundRequest?.status ?? "",
    );

  return (
    <main className="ticket-page flex min-h-screen items-center justify-center bg-zinc-50 px-4 py-10">
      <Card className="ticket-card w-full max-w-lg">
        <CardHeader>
          <div className="flex items-start justify-between gap-3">
            <div>
              <CardDescription>Aviator Music</CardDescription>
              <CardTitle>
                {sellerTicket ? "Billet vendeur" : "Billet numérique"}
              </CardTitle>
            </div>
            <Badge variant={ticket.status === "valid" ? "default" : "outline"}>
              {ticketStatusLabels[ticket.status] ?? ticket.status}
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-5">
          {!ticketActive ? (
            <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm leading-6 text-red-900">
              Ce billet n&apos;est plus valable pour l&apos;entrée.
            </p>
          ) : sellerTicket ? (
            <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm leading-6 text-amber-950">
              Billet vendeur : présentez ou partagez le code unique ci-dessous.
              Ce billet n&apos;a pas de QR code.
            </p>
          ) : (
            <div className="flex justify-center rounded-2xl border bg-white p-5">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={`/api/tickets/${ticket.id}/qr?token=${encodeURIComponent(ticket.qr_token)}`}
                alt={`QR du billet ${ticket.ticket_code}`}
                className="h-56 w-56"
              />
            </div>
          )}

          <dl className="grid gap-3 text-sm">
            <div className="flex justify-between gap-4">
              <dt className="text-muted-foreground">Code billet</dt>
              <dd className="font-mono font-bold">{ticket.ticket_code}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-muted-foreground">Événement</dt>
              <dd className="text-right">{event?.name ?? "-"}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-muted-foreground">Catégorie</dt>
              <dd className="text-right">{tier?.name ?? "-"}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-muted-foreground">Prix</dt>
              <dd className="text-right">
                {formatWalletAmount(ticket.total_price, currency)}
              </dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-muted-foreground">Acheteur</dt>
              <dd className="text-right">{ticket.buyer_name ?? "-"}</dd>
            </div>
          </dl>

          {ticketActive ? (
            <TicketActions
              ticketId={ticket.id}
              ticketCode={ticket.ticket_code}
              buyerName={ticket.buyer_name}
              buyerPhone={ticket.buyer_phone}
              qrToken={ticket.qr_token}
              showQr={!sellerTicket}
            />
          ) : null}

          {confirmedRefund ? (
            <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
              Remboursement confirmé par{" "}
              {confirmedRefund.provider === "manual" ? "un traitement manuel" : "le prestataire"}{" "}
              (référence {confirmedRefund.provider_reference}).
            </p>
          ) : refundRequest
            && ["requested", "approved"].includes(refundRequest.status) ? (
            <p className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-900">
              {refundRequest.status === "approved"
                ? "Votre demande est approuvée. Le remboursement n’est pas encore confirmé."
                : "Votre demande de remboursement est en cours d’examen."}
            </p>
          ) : canRequestRefund ? (
            <form
              action={submitRefundRequest}
              className="grid gap-3 rounded-xl border border-zinc-200 p-4"
            >
              <input type="hidden" name="ticket_id" value={ticket.id} />
              <input type="hidden" name="token" value={ticket.qr_token} />
              <label
                htmlFor="refund-reason"
                className="text-sm font-semibold text-zinc-800"
              >
                Demander un remboursement
              </label>
              <textarea
                id="refund-reason"
                name="reason"
                required
                maxLength={1000}
                rows={3}
                className="rounded-lg border border-zinc-200 p-3 text-sm"
                placeholder="Expliquez le motif de votre demande."
              />
              <PendingNativeButton
                type="submit"
                className="h-10 rounded-lg bg-zinc-950 px-4 text-sm font-semibold text-white"
              >
                Envoyer la demande
              </PendingNativeButton>
            </form>
          ) : null}
        </CardContent>
      </Card>
    </main>
  );
}
