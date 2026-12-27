import { notFound } from "next/navigation";

import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { createAdminClient } from "@/lib/supabase/admin";
import { TicketActions } from "@/components/tickets/ticket-actions";
import { hasConfirmedPaymentForTicket } from "@/lib/payments/ticket-activation";
import { isWalletCurrency } from "@/lib/wallets/format-money";

type ConfirmationPageProps = {
  params: Promise<{ ticketId: string }>;
};

export const instant = false;

export default async function ConfirmationPage({
  params,
}: ConfirmationPageProps) {
  const { ticketId } = await params;
  const admin = createAdminClient();

  const { data: ticket, error } = await admin
    .from("tickets")
    .select(
      "id, seller_id, tier_id, ticket_code, qr_token, status, payment_confirmed, buyer_name, buyer_phone, currency, total_price",
    )
    .eq("id", ticketId)
    .maybeSingle();

  if (error) {
    throw new Error(error.message);
  }

  if (!ticket) {
    notFound();
  }

  const currency = isWalletCurrency(ticket.currency) ? ticket.currency : null;
  if (
    !currency
    || !["valid", "used"].includes(ticket.status)
    || !ticket.payment_confirmed
    || !(await hasConfirmedPaymentForTicket(ticket.id, ticket.total_price, currency))
  ) {
    notFound();
  }

  const sellerTicket = ticket.seller_id !== null;

  return (
    <main className="flex min-h-screen items-center justify-center bg-zinc-50 px-4 py-10">
      <Card className="w-full max-w-md">
        <CardHeader>
          <div className="flex items-start justify-between gap-3">
            <div>
              <CardDescription>Confirmation de paiement</CardDescription>
              <CardTitle>Billet confirmé</CardTitle>
            </div>
            <Badge variant={ticket.status === "valid" ? "default" : "outline"}>
              {ticket.status === "valid" ? "Valide" : ticket.status}
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-3 text-sm">
          {sellerTicket ? (
            <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 leading-6 text-amber-950">
              Billet vendeur : présentez ou partagez ce code unique. Aucun QR
              code n&apos;est émis pour ce parcours.
            </p>
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={`/api/tickets/${ticket.id}/qr?token=${encodeURIComponent(ticket.qr_token)}`}
              alt={`QR du billet ${ticket.ticket_code}`}
              className="mx-auto h-56 w-56"
            />
          )}
          <p>
            <span className="text-muted-foreground">Code billet :</span>{" "}
            <strong className="font-mono">{ticket.ticket_code}</strong>
          </p>
          <p>
            <span className="text-muted-foreground">Acheteur :</span>{" "}
            {ticket.buyer_name}
          </p>
          <TicketActions
            ticketId={ticket.id}
            ticketCode={ticket.ticket_code}
            buyerName={ticket.buyer_name}
            buyerPhone={ticket.buyer_phone}
            qrToken={ticket.qr_token}
            showQr={!sellerTicket}
          />
        </CardContent>
      </Card>
    </main>
  );
}
