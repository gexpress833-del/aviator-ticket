"use server";

import { revalidatePath } from "next/cache";

import { requireRole } from "@/lib/auth/guards";
import { createAdminClient } from "@/lib/supabase/admin";

function textValue(formData: FormData, name: string) {
  return String(formData.get(name) ?? "").trim();
}

function dateValue(formData: FormData) {
  const value = textValue(formData, "starts_at");
  return value ? new Date(value).toISOString() : null;
}

export async function createEvent(formData: FormData) {
  const { profile } = await requireRole(["admin"]);
  const admin = createAdminClient();

  const name = textValue(formData, "name");
  const location = textValue(formData, "location");
  const description = textValue(formData, "description");
  const status = textValue(formData, "status");

  if (!name) {
    throw new Error("Le titre de l'événement est requis.");
  }

  if (!["draft", "published", "cancelled", "completed"].includes(status)) {
    throw new Error("Statut d'événement invalide.");
  }

  let startsAt: string | null;
  try {
    startsAt = dateValue(formData);
  } catch {
    throw new Error("La date de l'événement est invalide.");
  }

  const { data: event, error } = await admin
    .from("events")
    .insert({
      name,
      location: location || null,
      description: description || null,
      starts_at: startsAt,
      status,
    })
    .select("id")
    .single();

  if (error) {
    throw new Error(`Impossible de créer l'événement : ${error.message}`);
  }

  await admin.from("audit_logs").insert({
    actor_id: profile.id,
    action: "event_created",
    entity_type: "event",
    entity_id: event.id,
    metadata: { name, status, location, starts_at: startsAt },
  });

  revalidatePath("/");
  revalidatePath("/admin/events");
}

export async function updateEvent(formData: FormData) {
  const { profile, supabase } = await requireRole(["admin"]);
  const admin = createAdminClient();

  const id = textValue(formData, "id");
  const name = textValue(formData, "name");
  const location = textValue(formData, "location");
  const description = textValue(formData, "description");
  const status = textValue(formData, "status");

  if (!id) {
    throw new Error("Événement invalide.");
  }
  if (!name) {
    throw new Error("Le titre de l'événement est requis.");
  }
  if (!["draft", "published", "cancelled", "completed"].includes(status)) {
    throw new Error("Statut d'événement invalide.");
  }

  let startsAt: string | null;
  try {
    startsAt = dateValue(formData);
  } catch {
    throw new Error("La date de l'événement est invalide.");
  }

  if (status !== "published") {
    const { error: scanError } = await supabase.rpc(
      "admin_set_event_scan_enabled",
      {
        p_event_id: id,
        p_scan_enabled: false,
      },
    );

    if (scanError) {
      throw new Error(
        `Impossible de verrouiller le scan avant la modification : ${scanError.message}`,
      );
    }
  }

  const { error } = await admin
    .from("events")
    .update({
      name,
      location: location || null,
      description: description || null,
      starts_at: startsAt,
      status,
    })
    .eq("id", id);

  if (error) {
    throw new Error(`Impossible de modifier l'événement : ${error.message}`);
  }

  await admin.from("audit_logs").insert({
    actor_id: profile.id,
    action: "event_updated",
    entity_type: "event",
    entity_id: id,
    metadata: { name, status, location, starts_at: startsAt },
  });

  revalidatePath("/");
  revalidatePath("/admin/events");
  revalidatePath("/scan");
}

export async function setEventScanEnabled(formData: FormData) {
  const { supabase } = await requireRole(["admin"]);
  const eventId = textValue(formData, "event_id");
  const enabledValue = textValue(formData, "scan_enabled");

  if (!eventId || !["true", "false"].includes(enabledValue)) {
    throw new Error("Événement ou état du scan invalide.");
  }

  const { error } = await supabase.rpc("admin_set_event_scan_enabled", {
    p_event_id: eventId,
    p_scan_enabled: enabledValue === "true",
  });

  if (error) {
    throw new Error(`Impossible de modifier l'état du scan : ${error.message}`);
  }

  revalidatePath("/admin/events");
  revalidatePath("/scan");
}

export async function createTier(formData: FormData) {
  const { profile } = await requireRole(["admin"]);
  const admin = createAdminClient();

  const eventId = textValue(formData, "event_id");
  const name = textValue(formData, "name");
  const priceUsd = Number(textValue(formData, "price_usd"));
  const totalQuota = Number(textValue(formData, "total_quota"));
  const sellerPoints = Number(textValue(formData, "seller_points"));

  if (!eventId || !name) {
    throw new Error("Événement et nom de catégorie requis.");
  }
  if (!Number.isFinite(priceUsd) || priceUsd < 0) {
    throw new Error("Le prix doit être positif ou nul.");
  }
  if (!Number.isInteger(totalQuota) || totalQuota < 0) {
    throw new Error("Le quota doit être un entier positif ou nul.");
  }
  if (!Number.isFinite(sellerPoints) || sellerPoints < 0) {
    throw new Error("Les points vendeur doivent être positifs ou nuls.");
  }

  const { data: tier, error } = await admin
    .from("ticket_tiers")
    .insert({
      event_id: eventId,
      name,
      price_usd: priceUsd,
      total_quota: totalQuota,
      sold_count: 0,
      seller_points: sellerPoints,
    })
    .select("id")
    .single();

  if (error) {
    throw new Error(`Impossible de créer la catégorie : ${error.message}`);
  }

  await admin.from("audit_logs").insert({
    actor_id: profile.id,
    action: "ticket_tier_created",
    entity_type: "ticket_tier",
    entity_id: tier.id,
    metadata: {
      event_id: eventId,
      name,
      price_usd: priceUsd,
      total_quota: totalQuota,
      seller_points: sellerPoints,
    },
  });

  revalidatePath("/");
  revalidatePath("/admin/events");
}

export async function updateTier(formData: FormData) {
  const { profile } = await requireRole(["admin"]);
  const admin = createAdminClient();

  const id = textValue(formData, "id");
  const name = textValue(formData, "name");
  const priceUsd = Number(textValue(formData, "price_usd"));
  const totalQuota = Number(textValue(formData, "total_quota"));
  const sellerPoints = Number(textValue(formData, "seller_points"));

  if (!id || !name) {
    throw new Error("Catégorie invalide.");
  }
  if (!Number.isFinite(priceUsd) || priceUsd < 0) {
    throw new Error("Le prix doit être positif ou nul.");
  }
  if (!Number.isInteger(totalQuota) || totalQuota < 0) {
    throw new Error("Le quota doit être un entier positif ou nul.");
  }
  if (!Number.isFinite(sellerPoints) || sellerPoints < 0) {
    throw new Error("Les points vendeur doivent être positifs ou nuls.");
  }

  const { data: existing, error: existingError } = await admin
    .from("ticket_tiers")
    .select("event_id, sold_count")
    .eq("id", id)
    .single();

  if (existingError || !existing) {
    throw new Error("Catégorie introuvable.");
  }

  if (totalQuota < existing.sold_count) {
    throw new Error(
      `Le quota ne peut pas être inférieur aux ${existing.sold_count} billets déjà vendus.`,
    );
  }

  const { error } = await admin
    .from("ticket_tiers")
    .update({
      name,
      price_usd: priceUsd,
      total_quota: totalQuota,
      seller_points: sellerPoints,
    })
    .eq("id", id);

  if (error) {
    throw new Error(`Impossible de modifier la catégorie : ${error.message}`);
  }

  await admin.from("audit_logs").insert({
    actor_id: profile.id,
    action: "ticket_tier_updated",
    entity_type: "ticket_tier",
    entity_id: id,
    metadata: {
      event_id: existing.event_id,
      name,
      price_usd: priceUsd,
      total_quota: totalQuota,
      sold_count: existing.sold_count,
      seller_points: sellerPoints,
    },
  });

  revalidatePath("/");
  revalidatePath("/admin/events");
}
