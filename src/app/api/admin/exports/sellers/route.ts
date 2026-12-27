import { connection, NextResponse } from "next/server";
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";

import { requireRole } from "@/lib/auth/guards";
import { createAdminClient } from "@/lib/supabase/admin";
import { formatWalletAmount } from "@/lib/wallets/format-money";

export async function GET() {
  await connection();
  await requireRole(["admin"]);
  const admin = createAdminClient();

  const { data: sellers, error: sellersError } = await admin
    .from("profiles")
    .select(
      "id, display_name, is_active",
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
    { data: wallets, error: walletsError },
    { data: ledgerEntries, error: ledgerEntriesError },
  ] = sellerIds.length
    ? await Promise.all([
        admin
          .from("seller_allocation_inventory")
          .select(
            "seller_id, allocated_quantity, activated_quantity, pending_quantity, remaining_quantity",
          )
          .in("seller_id", sellerIds),
        admin
          .from("seller_wallets")
          .select("seller_id, currency, available_balance, pending_balance")
          .in("seller_id", sellerIds),
        admin
          .from("wallet_ledger_entries")
          .select("seller_id, is_simulated")
          .in("seller_id", sellerIds),
      ])
    : [
        { data: [], error: null },
        { data: [], error: null },
        { data: [], error: null },
      ];

  if (allocationsError || walletsError || ledgerEntriesError) {
    const message =
      allocationsError?.message
      ?? walletsError?.message
      ?? ledgerEntriesError?.message;
    return NextResponse.json(
      { error: `Export impossible : ${message}` },
      { status: 500 },
    );
  }

  const rows = (sellers ?? []).map((seller) => {
    const sellerAllocations = (allocations ?? []).filter(
      (row) => row.seller_id === seller.id,
    );
    const sellerWallets = (wallets ?? []).filter(
      (wallet) => wallet.seller_id === seller.id,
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
    const usdWallet = sellerWallets.find((wallet) => wallet.currency === "USD");
    const cdfWallet = sellerWallets.find((wallet) => wallet.currency === "CDF");
    const simulatedEntries = (ledgerEntries ?? []).filter(
      (entry) => entry.seller_id === seller.id && entry.is_simulated,
    ).length;
    const realEntries = (ledgerEntries ?? []).filter(
      (entry) => entry.seller_id === seller.id && !entry.is_simulated,
    ).length;

    return [
      seller.display_name ?? "",
      seller.id,
      seller.is_active ? "Oui" : "Non",
      allocated,
      activated,
      pending,
      remaining,
      usdWallet
        ? formatWalletAmount(usdWallet.available_balance, "USD")
        : "Non initialisé",
      usdWallet
        ? formatWalletAmount(usdWallet.pending_balance, "USD")
        : "Non initialisé",
      cdfWallet
        ? formatWalletAmount(cdfWallet.available_balance, "CDF")
        : "Non initialisé",
      cdfWallet
        ? formatWalletAmount(cdfWallet.pending_balance, "CDF")
        : "Non initialisé",
      `${simulatedEntries} simulées / ${realEntries} réelles`,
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
      "Disponible USD",
      "En attente USD",
      "Disponible CDF",
      "En attente CDF",
      "Écritures ledger",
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
