"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { randomUUID } from "node:crypto";

import { requireRole } from "@/lib/auth/guards";
import { createAdminClient } from "@/lib/supabase/admin";

function textValue(formData: FormData, name: string) {
  return String(formData.get(name) ?? "").trim();
}

export async function updateSeller(formData: FormData) {
  const { profile } = await requireRole(["admin"]);
  const admin = createAdminClient();

  const sellerId = textValue(formData, "seller_id");
  const maxUnsettledCash = Number(textValue(formData, "max_unsettled_cash"));
  const isActive = textValue(formData, "is_active") === "true";
  const cashTicketLimit = Number(
    textValue(formData, "cash_ticket_limit") || "0",
  );

  if (!sellerId) {
    throw new Error("Vendeur invalide.");
  }

  if (
    !Number.isFinite(maxUnsettledCash)
    || maxUnsettledCash < 0
  ) {
    throw new Error("Le plafond cash doit être positif ou nul.");
  }
  if (!Number.isInteger(cashTicketLimit) || cashTicketLimit < 0) {
    throw new Error(
      "La limite de billets cash doit être un entier positif ou nul.",
    );
  }

  const { data: seller, error: sellerError } = await admin
    .from("profiles")
    .select("id, role")
    .eq("id", sellerId)
    .single();

  if (sellerError || !seller || seller.role !== "vendeur") {
    throw new Error("Vendeur introuvable.");
  }

  const { error } = await admin
    .from("profiles")
    .update({
      max_unsettled_cash: maxUnsettledCash,
      cash_ticket_limit: cashTicketLimit,
      is_active: isActive,
    })
    .eq("id", sellerId);

  if (error) {
    throw new Error(`Impossible de modifier le vendeur : ${error.message}`);
  }

  await admin.from("audit_logs").insert({
    actor_id: profile.id,
    action: "seller_profile_updated",
    entity_type: "seller",
    entity_id: sellerId,
    metadata: {
      max_unsettled_cash: maxUnsettledCash,
      cash_ticket_limit: cashTicketLimit,
      is_active: isActive,
    },
  });

  revalidatePath("/admin/sellers");
  revalidatePath("/vendeur");
}

export async function recordSellerSettlement(formData: FormData) {
  await requireRole(["admin"]);
  const admin = createAdminClient();

  const sellerId = textValue(formData, "seller_id");
  const amount = Number(textValue(formData, "amount_usd"));
  const reason = textValue(formData, "reason");

  if (!sellerId) {
    throw new Error("Vendeur invalide.");
  }

  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error("Le montant du reversement doit être supérieur à zéro.");
  }
  if (!reason) {
    throw new Error("Un motif est obligatoire pour le reversement.");
  }

  const { error } = await admin.rpc("record_seller_settlement", {
    p_seller_id: sellerId,
    p_amount_usd: amount,
    p_reason: reason || null,
  });

  if (error) {
    throw new Error(`Reversement impossible : ${error.message}`);
  }

  revalidatePath("/admin/sellers");
  revalidatePath("/vendeur");
}

export async function sellPhysicalTicket(formData: FormData) {
  const { supabase } = await requireRole(["vendeur", "admin"]);

  const eventId = textValue(formData, "event_id");
  const tierId = textValue(formData, "tier_id");
  const buyerName = textValue(formData, "buyer_name");
  const buyerPhone = textValue(formData, "buyer_phone");
  const paymentMethod = textValue(formData, "payment_method");

  if (!eventId || !tierId || !buyerName || !buyerPhone) {
    throw new Error("Événement, catégorie, nom et téléphone sont requis.");
  }

  if (!["cash", "mobile_money"].includes(paymentMethod)) {
    throw new Error("Mode de paiement invalide.");
  }

  const rawCode = randomUUID().replaceAll("-", "").toUpperCase();
  const ticketCode = `AVI-${rawCode.slice(0, 12)}`;
  const qrToken = randomUUID();
  const paymentConfirmed = paymentMethod === "mobile_money";

  const { data: ticketId, error } = await supabase.rpc("sell_ticket", {
    p_event_id: eventId,
    p_tier_id: tierId,
    p_ticket_code: ticketCode,
    p_qr_token: qrToken,
    p_payment_confirmed: paymentConfirmed,
    p_buyer_name: buyerName,
    p_buyer_phone: buyerPhone,
  });

  if (error) {
    throw new Error(`Vente impossible : ${error.message}`);
  }

  revalidatePath("/vendeur");
  revalidatePath("/admin/sellers");
  revalidatePath("/");

  redirect(`/tickets/${ticketId}?token=${encodeURIComponent(qrToken)}`);
}

export async function paySellerPoints(formData: FormData) {
  await requireRole(["admin"]);
  const admin = createAdminClient();

  const sellerId = textValue(formData, "seller_id");
  const amount = Number(textValue(formData, "amount"));
  const reason = textValue(formData, "reason");

  if (!sellerId) {
    throw new Error("Vendeur invalide.");
  }

  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error("Le paiement de points doit être supérieur à zéro.");
  }

  if (!reason) {
    throw new Error("Un motif est obligatoire.");
  }

  const { error } = await admin.rpc("pay_seller_points", {
    p_seller_id: sellerId,
    p_amount: amount,
    p_reason: reason,
  });

  if (error) {
    throw new Error(`Paiement de points impossible : ${error.message}`);
  }

  revalidatePath("/admin/sellers");
  revalidatePath("/vendeur");
}

export async function adjustSellerPoints(formData: FormData) {
  await requireRole(["admin"]);
  const admin = createAdminClient();

  const sellerId = textValue(formData, "seller_id");
  const amount = Number(textValue(formData, "amount"));
  const reason = textValue(formData, "reason");

  if (!sellerId) {
    throw new Error("Vendeur invalide.");
  }

  if (!Number.isFinite(amount) || amount === 0) {
    throw new Error("Le montant d'ajustement ne peut pas être nul.");
  }

  if (!reason) {
    throw new Error("Un motif obligatoire est requis pour l'ajustement.");
  }

  const { error } = await admin.rpc("adjust_seller_points", {
    p_seller_id: sellerId,
    p_amount: amount,
    p_reason: reason,
  });

  if (error) {
    throw new Error(`Ajustement impossible : ${error.message}`);
  }

  revalidatePath("/admin/sellers");
  revalidatePath("/vendeur");
}
