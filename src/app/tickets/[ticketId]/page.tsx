import { notFound } from "next/navigation";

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

export const instant = false;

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
      "id, event_id, tier_id, ticket_code, qr_token, status, payment_confirmed, buyer_name, buyer_phone, ticket_tiers(name, price_usd), events(name, location, starts_at)",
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
  const event = Array.isArray(ticket.events)
    ? ticket.events[0]
    : ticket.events;

  return (
    <main className="ticket-page flex min-h-screen items-center justify-center bg-zinc-50 px-4 py-10">
      <Card className="ticket-card w-full max-w-lg">
        <CardHeader>
          <div className="flex items-start justify-between gap-3">
            <div>
              <CardDescription>Aviator Music</CardDescription>
              <CardTitle>Billet numérique</CardTitle>
            </div>
            <Badge variant={ticket.status === "valid" ? "default" : "outline"}>
              {ticket.status === "valid" ? "Valide" : ticket.status}
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="flex justify-center rounded-2xl border bg-white p-5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={`/api/tickets/${ticket.id}/qr?token=${encodeURIComponent(ticket.qr_token)}`}
              alt={`QR du billet ${ticket.ticket_code}`}
              className="h-56 w-56"
            />
          </div>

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
                {Number(tier?.price_usd ?? 0).toFixed(2)} USD
              </dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-muted-foreground">Acheteur</dt>
              <dd className="text-right">{ticket.buyer_name ?? "-"}</dd>
            </div>
          </dl>

          <TicketActions
            ticketId={ticket.id}
            ticketCode={ticket.ticket_code}
            buyerName={ticket.buyer_name}
            buyerPhone={ticket.buyer_phone}
            qrToken={ticket.qr_token}
          />
        </CardContent>
      </Card>
    </main>
  );
}
