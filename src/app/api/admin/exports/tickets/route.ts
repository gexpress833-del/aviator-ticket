import { connection, NextResponse } from "next/server";
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";

import { requireRole } from "@/lib/auth/guards";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  formatWalletAmount,
} from "@/lib/wallets/format-money";

export async function GET(request: Request) {
  await connection();
  await requireRole(["admin"]);
  const admin = createAdminClient();
  const url = new URL(request.url);
  const eventId = url.searchParams.get("event");

  let query = admin
    .from("tickets")
    .select(
      "id, ticket_code, event_id, tier_id, seller_id, payment_confirmed, status, buyer_name, buyer_phone, used_at, created_at, currency, total_price, seller_commission_amount, ticket_tiers(name), events(name)",
    )
    .order("created_at", { ascending: false });

  if (eventId) {
    query = query.eq("event_id", eventId);
  }

  const { data: tickets, error } = await query;

  if (error) {
    return NextResponse.json(
      { error: `Export impossible : ${error.message}` },
      { status: 500 },
    );
  }

  const ticketList = tickets ?? [];
  const ticketIds = ticketList.map((ticket) => ticket.id).filter(Boolean);
  const { data: paymentAttempts, error: attemptsError } = ticketIds.length
    ? await admin
        .from("payment_attempts")
        .select(
          "ticket_id, status, provider, currency, total_price, seller_commission_amount",
        )
        .in("ticket_id", ticketIds)
    : { data: [], error: null };

  if (attemptsError) {
    return NextResponse.json(
      { error: `Export impossible : ${attemptsError.message}` },
      { status: 500 },
    );
  }

  const attemptsByTicket = new Map(
    (paymentAttempts ?? []).map((attempt) => [attempt.ticket_id, attempt]),
  );

  const rows = ticketList.map((ticket) => {
    const tier = Array.isArray(ticket.ticket_tiers)
      ? ticket.ticket_tiers[0]
      : ticket.ticket_tiers;
    const event = Array.isArray(ticket.events)
      ? ticket.events[0]
      : ticket.events;

    return [
      ticket.ticket_code,
      event?.name ?? "",
      tier?.name ?? "",
      ticket.seller_id ? "Physique" : "En ligne",
      ticket.seller_id ?? "",
      ticket.currency === "USD"
        ? formatWalletAmount(ticket.total_price, "USD")
        : "",
      ticket.currency === "CDF"
        ? formatWalletAmount(ticket.total_price, "CDF")
        : "",
      ticket.currency === "USD"
        ? formatWalletAmount(ticket.seller_commission_amount ?? 0, "USD")
        : "",
      ticket.currency === "CDF"
        ? formatWalletAmount(ticket.seller_commission_amount ?? 0, "CDF")
        : "",
      ticket.status,
      ticket.buyer_name ?? "",
      ticket.buyer_phone ?? "",
      ticket.created_at
        ? new Date(ticket.created_at).toLocaleString("fr-FR")
        : "",
      ticket.used_at
        ? new Date(ticket.used_at).toLocaleString("fr-FR")
        : "",
      attemptsByTicket.get(ticket.id)?.provider === "mock"
        ? "Simulé"
        : attemptsByTicket.get(ticket.id)
          ? "Réel"
          : "—",
    ];
  });

  const pdf = new jsPDF({
    orientation: "landscape",
    unit: "mm",
    format: "a4",
  });

  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(16);
  pdf.text("Aviator Music - Export des ventes / billets", 14, 16);
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(9);
  pdf.text(
    `Généré le ${new Date().toLocaleString("fr-FR")} - ${rows.length} billet(s)`,
    14,
    22,
  );

  autoTable(pdf, {
    startY: 28,
    head: [[
      "Référence",
      "Événement",
      "Catégorie",
      "Canal",
      "Vendeur",
      "Montant USD",
      "Montant CDF",
      "Commission USD",
      "Commission CDF",
      "Statut",
      "Acheteur",
      "Téléphone",
      "Créé",
      "Utilisé",
      "Paiement",
    ]],
    body: rows,
    styles: {
      font: "helvetica",
      fontSize: 7,
      cellPadding: 1.5,
      overflow: "linebreak",
    },
    headStyles: {
      fillColor: [185, 28, 28],
      textColor: 255,
      fontStyle: "bold",
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    margin: { left: 8, right: 8 },
  });

  const pdfBytes = pdf.output("arraybuffer");
  const blob = new Blob([pdfBytes], { type: "application/pdf" });

  return new NextResponse(blob, {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition":
        'attachment; filename="ventes-billets.pdf"',
      "Cache-Control": "no-store",
    },
  });
}
