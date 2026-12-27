import QRCode from "qrcode";
import { NextResponse } from "next/server";

import { createAdminClient } from "@/lib/supabase/admin";
import { hasConfirmedPaymentForTicket } from "@/lib/payments/ticket-activation";
import { isWalletCurrency } from "@/lib/wallets/format-money";

export async function GET(
  request: Request,
  context: { params: Promise<{ ticketId: string }> },
) {
  const { ticketId } = await context.params;
  const requestUrl = new URL(request.url);
  const token = requestUrl.searchParams.get("token");

  if (!token) {
    return NextResponse.json(
      { error: "Jeton billet requis." },
      { status: 403 },
    );
  }

  const admin = createAdminClient();

  const { data: ticket, error } = await admin
    .from("tickets")
    .select(
      "ticket_code, qr_token, seller_id, status, payment_confirmed, currency, total_price",
    )
    .eq("id", ticketId)
    .maybeSingle();

  if (error || !ticket) {
    return NextResponse.json(
      { error: "Billet introuvable." },
      { status: 404 },
    );
  }

  if (ticket.qr_token !== token) {
    return NextResponse.json(
      { error: "Jeton billet invalide." },
      { status: 403 },
    );
  }

  if (ticket.seller_id !== null) {
    return NextResponse.json(
      { error: "Les billets vendeur utilisent un code unique, sans QR." },
      { status: 403 },
    );
  }

  const currency = isWalletCurrency(ticket.currency) ? ticket.currency : null;
  if (
    !currency
    || !["valid", "used"].includes(ticket.status)
    || !ticket.payment_confirmed
    || !(await hasConfirmedPaymentForTicket(ticketId, ticket.total_price, currency))
  ) {
    return NextResponse.json(
      { error: "Le billet n'est pas activé par un paiement confirmé." },
      { status: 403 },
    );
  }

  const verificationUrl =
    `${requestUrl.origin}/tickets/${ticketId}` +
    `?token=${encodeURIComponent(ticket.qr_token)}`;

  const png = await QRCode.toBuffer(verificationUrl, {
    type: "png",
    width: 720,
    margin: 2,
    errorCorrectionLevel: "M",
  });

  const pngBlob = new Blob([new Uint8Array(png)], {
    type: "image/png",
  });

  return new NextResponse(pngBlob, {
    headers: {
      "Content-Type": "image/png",
      "Content-Disposition":
        `attachment; filename="billet-${ticket.ticket_code}.png"`,
      "Cache-Control": "private, no-store",
    },
  });
}
