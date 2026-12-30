import type { SupabaseClient } from "@supabase/supabase-js";

export type EventEntryCount = {
  event_id: string;
  checked_in_count: number;
};

export async function readEventEntryCount(
  supabase: SupabaseClient,
  eventId: string,
): Promise<EventEntryCount> {
  const { data, error } = await supabase.rpc("get_event_entry_count", {
    p_event_id: eventId,
  });

  if (error) throw error;
  const row = Array.isArray(data) ? data[0] : data;
  if (
    !row
    || typeof row !== "object"
    || !("event_id" in row)
    || !("checked_in_count" in row)
    || typeof row.event_id !== "string"
  ) {
    throw new Error("Réponse compteur d’entrées invalide.");
  }

  const checkedInCount = Number(row.checked_in_count);
  if (!Number.isSafeInteger(checkedInCount) || checkedInCount < 0) {
    throw new Error("Compteur d’entrées invalide.");
  }
  return { event_id: row.event_id, checked_in_count: checkedInCount };
}
