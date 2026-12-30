"use server";

import { requireRole } from "@/lib/auth/guards";
import { readEventEntryCount, type EventEntryCount } from "@/lib/entries/entry-count";

export type ScanEventState = {
  event_id: string;
  event_name: string;
  scan_enabled: boolean;
};

export type TicketScanResponse = {
  outcome: "valid" | "used" | "invalid" | "not_found" | "scan_locked";
  event_id?: string;
  event_name?: string;
  scan_enabled?: boolean;
  ticket_code?: string;
  status?: string;
  used_at?: string | null;
};

type ScanStatusResponse = {
  outcome: "scan_status";
  events: ScanEventState[];
};

type ScanRpcResponse = TicketScanResponse | ScanStatusResponse;

function isScanEventState(value: unknown): value is ScanEventState {
  if (!value || typeof value !== "object") return false;
  const event = value as Record<string, unknown>;

  return typeof event.event_id === "string"
    && typeof event.event_name === "string"
    && typeof event.scan_enabled === "boolean";
}

function isScanRpcResponse(value: unknown): value is ScanRpcResponse {
  if (!value || typeof value !== "object") return false;
  const response = value as Record<string, unknown>;

  if (response.outcome === "scan_status") {
    return Array.isArray(response.events)
      && response.events.every(isScanEventState);
  }

  const isTicketOutcome = [
    "valid",
    "used",
    "invalid",
    "not_found",
    "scan_locked",
  ].includes(String(response.outcome));
  if (!isTicketOutcome) return false;

  return (response.event_id === undefined
      || typeof response.event_id === "string")
    && (response.event_name === undefined
      || typeof response.event_name === "string")
    && (response.scan_enabled === undefined
      || typeof response.scan_enabled === "boolean")
    && (response.ticket_code === undefined
      || typeof response.ticket_code === "string")
    && (response.status === undefined
      || typeof response.status === "string")
    && (response.used_at === undefined
      || response.used_at === null
      || typeof response.used_at === "string");
}

async function callVerifyTicket(input: string | null) {
  const { supabase } = await requireRole(["verificateur", "admin"]);
  const { data, error } = await supabase.rpc("verify_ticket", {
    p_input: input,
  });

  if (error) {
    throw new Error(`Impossible de vérifier le scan : ${error.message}`);
  }

  if (!isScanRpcResponse(data)) {
    throw new Error("Réponse inattendue du service de vérification.");
  }

  return data;
}

export async function getScanStates() {
  const result = await callVerifyTicket(null);

  if (result.outcome !== "scan_status") {
    throw new Error("Le service n'a pas retourné l'état des événements.");
  }

  return result.events;
}

export async function getEventEntryCounts(eventIds: string[]): Promise<EventEntryCount[]> {
  const normalizedIds = [...new Set(eventIds)];
  if (
    normalizedIds.length > 50
    || normalizedIds.some((eventId) => !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(eventId))
  ) {
    throw new Error("Événement invalide.");
  }

  const { supabase } = await requireRole(["verificateur", "admin"]);
  return Promise.all(normalizedIds.map((eventId) => readEventEntryCount(supabase, eventId)));
}

export async function verifyScannedTicket(input: string) {
  const normalized = input.trim();
  if (!normalized) {
    throw new Error("Code billet ou QR requis.");
  }

  const result = await callVerifyTicket(normalized);

  if (result.outcome === "scan_status") {
    throw new Error("Réponse d'état reçue à la place du résultat du billet.");
  }

  return result;
}
