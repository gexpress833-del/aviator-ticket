"use server";

import { requireRole } from "@/lib/auth/guards";

export type ScanResolvedTicket = {
  found: boolean;
  status: "not_found" | "valid" | "used" | "pending" | "cancelled" | "refunded";
  ticket_id?: string;
  ticket_code?: string;
  qr_token?: string;
  payment_confirmed?: boolean;
  buyer_name?: string | null;
  tier_name?: string;
  event_name?: string;
  used_at?: string | null;
  verified_by?: string | null;
};

export async function resolveTicket(input: string) {
  const { supabase, profile } = await requireRole([
    "verificateur",
    "admin",
  ]);

  const normalized = input.trim();
  if (!normalized) {
    throw new Error("Saisissez un code billet ou scannez un QR.");
  }

  const { data, error } = await supabase.rpc("resolve_ticket_for_scan", {
    p_input: normalized,
  });

  if (error) {
    throw new Error(`Impossible de lire le billet : ${error.message}`);
  }

  return {
    ticket: data as ScanResolvedTicket,
    verifierId: profile.id,
  };
}

export async function verifyScannedTicket(qrToken: string) {
  const { supabase, profile } = await requireRole([
    "verificateur",
    "admin",
  ]);

  if (!qrToken.trim()) {
    throw new Error("Jeton billet requis.");
  }

  const { data, error } = await supabase.rpc("verify_ticket", {
    p_qr_token: qrToken.trim(),
  });

  if (error) {
    const message = error.message.toLowerCase();

    if (message.includes("not found")) {
      return { outcome: "not_found" as const };
    }

    if (
      message.includes("already") ||
      message.includes("not valid")
    ) {
      const resolution = await resolveTicket(qrToken);
      return {
        outcome: "invalid" as const,
        ticket: resolution.ticket,
      };
    }

    throw new Error(`Erreur de vérification : ${error.message}`);
  }

  const resolution = await resolveTicket(qrToken);

  return {
    outcome: "valid" as const,
    ticketId: data as string,
    ticket: resolution.ticket,
    verifierId: profile.id,
  };
}
