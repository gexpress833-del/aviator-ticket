import "server-only";

import { createClient } from "@/lib/supabase/server";

export type FeaturedEvent = {
  id: string;
  name: string;
  location: string | null;
  description: string | null;
  starts_at: string | null;
};

export async function getFeaturedEvent(): Promise<FeaturedEvent | null> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("events")
    .select("id, name, location, description, starts_at")
    .eq("status", "published")
    .order("starts_at", { ascending: true, nullsFirst: false })
    .limit(1)
    .maybeSingle();

  return data;
}

export function formatEventDate(
  startsAt: string | null | undefined,
  options: { includeTime?: boolean } = {},
): string | null {
  if (!startsAt) return null;

  const date = new Date(startsAt);
  if (Number.isNaN(date.getTime())) return null;

  return new Intl.DateTimeFormat("fr-FR", {
    dateStyle: "long",
    ...(options.includeTime ? { timeStyle: "short" } : {}),
    timeZone: "Africa/Lubumbashi",
  }).format(date);
}
