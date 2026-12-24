import { connection, NextResponse } from "next/server";
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";

import { requireRole } from "@/lib/auth/guards";
import { createAdminClient } from "@/lib/supabase/admin";

export async function GET(request: Request) {
  await connection();
  await requireRole(["admin"]);
  const admin = createAdminClient();
  const url = new URL(request.url);
  const eventId = url.searchParams.get("event");

  let query = admin
    .from("tickets")
    .select(
      "ticket_code, event_id, tier_id, seller_id, payment_confirmed, status, buyer_name, buyer_phone, used_at, created_at, ticket_tiers(name, price_usd), events(name)",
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

  const rows = (tickets ?? []).map((ticket) => {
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
      `${Number(tier?.price_usd ?? 0).toFixed(2)} USD`,
      ticket.status,
      ticket.buyer_name ?? "",
      ticket.buyer_phone ?? "",
      ticket.created_at
        ? new Date(ticket.created_at).toLocaleString("fr-FR")
        : "",
      ticket.used_at
        ? new Date(ticket.used_at).toLocaleString("fr-FR")
        : "",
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
      "Montant",
      "Statut",
      "Acheteur",
      "Téléphone",
      "Créé",
      "Utilisé",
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
