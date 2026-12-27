import { connection, NextResponse } from "next/server";
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";

import { requireRole } from "@/lib/auth/guards";
import { createAdminClient } from "@/lib/supabase/admin";

export async function GET() {
  await connection();
  await requireRole(["admin"]);
  const admin = createAdminClient();

  const { data: sellers, error: sellersError } = await admin
    .from("profiles")
    .select(
      "id, display_name, is_active, points_balance, points_debt",
    )
    .eq("role", "vendeur")
    .order("display_name");

  if (sellersError) {
    return NextResponse.json(
      { error: `Export impossible : ${sellersError.message}` },
      { status: 500 },
    );
  }

  const sellerIds = (sellers ?? []).map((seller) => seller.id);
  const [
    { data: allocations, error: allocationsError },
    { data: pointTransactions, error: pointsError },
  ] = sellerIds.length
    ? await Promise.all([
        admin
          .from("seller_allocation_inventory")
          .select(
            "seller_id, allocated_quantity, activated_quantity, pending_quantity, remaining_quantity",
          )
          .in("seller_id", sellerIds),
        admin
          .from("point_transactions")
          .select("seller_id, type, points")
          .in("seller_id", sellerIds),
      ])
    : [
        { data: [], error: null },
        { data: [], error: null },
      ];

  if (allocationsError || pointsError) {
    const message = allocationsError?.message ?? pointsError?.message;
    return NextResponse.json(
      { error: `Export impossible : ${message}` },
      { status: 500 },
    );
  }

  const rows = (sellers ?? []).map((seller) => {
    const sellerAllocations = (allocations ?? []).filter(
      (row) => row.seller_id === seller.id,
    );
    const transactions = (pointTransactions ?? []).filter(
      (row) => row.seller_id === seller.id,
    );
    const allocated = sellerAllocations.reduce(
      (total, row) => total + Number(row.allocated_quantity),
      0,
    );
    const activated = sellerAllocations.reduce(
      (total, row) => total + Number(row.activated_quantity),
      0,
    );
    const pending = sellerAllocations.reduce(
      (total, row) => total + Number(row.pending_quantity),
      0,
    );
    const remaining = sellerAllocations.reduce(
      (total, row) => total + Number(row.remaining_quantity),
      0,
    );
    const paid = transactions
      .filter((row) => row.type === "payout")
      .reduce((total, row) => total + Math.abs(Number(row.points)), 0);
    const adjustments = transactions
      .filter((row) => row.type === "adjustment")
      .reduce((total, row) => total + Number(row.points), 0);

    return [
      seller.display_name ?? "",
      seller.id,
      seller.is_active ? "Oui" : "Non",
      allocated,
      activated,
      pending,
      remaining,
      `${Number(seller.points_balance ?? 0).toFixed(2)} pts`,
      `${Number(seller.points_debt ?? 0).toFixed(2)} pts`,
      `${paid.toFixed(2)} pts`,
      `${adjustments.toFixed(2)} pts`,
    ];
  });

  const pdf = new jsPDF({
    orientation: "landscape",
    unit: "mm",
    format: "a4",
  });

  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(16);
  pdf.text("Aviator Music - Stocks attribués aux vendeurs", 14, 16);
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(9);
  pdf.text(
    `Généré le ${new Date().toLocaleString("fr-FR")} - ${rows.length} vendeur(s)`,
    14,
    22,
  );

  autoTable(pdf, {
    startY: 28,
    head: [[
      "Nom",
      "ID",
      "Actif",
      "Attribués",
      "Activés",
      "En attente",
      "Restants",
      "Points disponibles",
      "Dette de points",
      "Points payés",
      "Ajustements",
    ]],
    body: rows,
    styles: {
      font: "helvetica",
      fontSize: 8,
      cellPadding: 2,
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
        'attachment; filename="stocks-vendeurs.pdf"',
      "Cache-Control": "no-store",
    },
  });
}
