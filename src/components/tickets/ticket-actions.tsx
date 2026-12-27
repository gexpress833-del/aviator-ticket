"use client";

import { Button } from "@/components/ui/button";

type TicketActionsProps = {
  ticketId: string;
  ticketCode: string;
  buyerName: string | null;
  buyerPhone: string | null;
  qrToken: string;
  showQr: boolean;
};

export function TicketActions({
  ticketId,
  ticketCode,
  buyerName,
  buyerPhone,
  qrToken,
  showQr,
}: TicketActionsProps) {
  const ticketUrl =
    typeof window === "undefined"
      ? ""
      : `${window.location.origin}/tickets/${ticketId}?token=${encodeURIComponent(qrToken)}`;

  function printTicket() {
    window.print();
  }

  function shareWhatsApp() {
    const message =
      `Billet Aviator Music\n` +
      `Code: ${ticketCode}\n` +
      `Acheteur: ${buyerName ?? "Non renseigné"}\n` +
      `Lien sécurisé: ${ticketUrl}`;
    const phone = buyerPhone?.replace(/\D/g, "") ?? "";
    const whatsappUrl = phone
      ? `https://wa.me/${phone}?text=${encodeURIComponent(message)}`
      : `https://wa.me/?text=${encodeURIComponent(message)}`;
    window.open(
      whatsappUrl,
      "_blank",
      "noopener,noreferrer",
    );
  }

  return (
    <div
      className={`grid gap-3 no-print ${
        showQr ? "sm:grid-cols-3" : "sm:grid-cols-2"
      }`}
    >
      {showQr ? (
        <a
          href={`/api/tickets/${ticketId}/qr?token=${encodeURIComponent(qrToken)}`}
          download={`billet-${ticketCode}.png`}
          className="inline-flex h-9 items-center justify-center rounded-lg border border-border bg-background px-3 text-sm font-medium"
        >
          Télécharger le QR
        </a>
      ) : null}
      <Button type="button" variant="outline" onClick={printTicket}>
        Imprimer / PDF
      </Button>
      <Button type="button" variant="secondary" onClick={shareWhatsApp}>
        {showQr ? "Partager WhatsApp" : "Partager le code"}
      </Button>
    </div>
  );
}
