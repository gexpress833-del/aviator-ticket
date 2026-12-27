"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { requireRole } from "@/lib/auth/guards";
import { createAdminClient } from "@/lib/supabase/admin";

function textValue(formData: FormData, name: string) {
  return String(formData.get(name) ?? "").trim();
}

export async function updateSeller(formData: FormData) {
  const { profile } = await requireRole(["admin"]);
  const admin = createAdminClient();

  const sellerId = textValue(formData, "seller_id");
  const isActive = textValue(formData, "is_active") === "true";

  if (!sellerId) {
    throw new Error("Vendeur invalide.");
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
    metadata: { is_active: isActive },
  });

  revalidatePath("/admin/sellers");
  revalidatePath("/vendeur");
}

export async function setSellerAllocation(formData: FormData) {
  const { supabase } = await requireRole(["admin"]);

  const sellerId = textValue(formData, "seller_id");
  const tierId = textValue(formData, "tier_id");
  const rawQuantity = textValue(formData, "allocated_quantity");
  const quantity = Number(rawQuantity);

  if (!sellerId || !tierId || rawQuantity === "") {
    throw new Error("Vendeur, catégorie et quantité de billets requis.");
  }
  if (!Number.isInteger(quantity) || quantity < 0) {
    throw new Error("Le stock attribué doit être un entier positif ou nul.");
  }

  const { error } = await supabase.rpc("set_seller_allocation", {
    p_seller_id: sellerId,
    p_tier_id: tierId,
    p_allocated_quantity: quantity,
  });

  if (error) {
    throw new Error(`Impossible d'attribuer le stock : ${error.message}`);
  }

  revalidatePath("/admin/sellers");
  revalidatePath("/vendeur");
}

export async function initiateSellerPayment(formData: FormData) {
  const { supabase } = await requireRole(["vendeur"]);
  const tierId = textValue(formData, "tier_id");
  const buyerName = textValue(formData, "buyer_name");
  const buyerPhone = textValue(formData, "buyer_phone");

  if (!tierId || !buyerName || !buyerPhone) {
    redirect("/vendeur?error=payment");
  }

  const { data, error } = await supabase.rpc(
    "initiate_mock_seller_payment",
    {
      p_tier_id: tierId,
      p_buyer_name: buyerName,
      p_buyer_phone: buyerPhone,
    },
  );

  if (error) {
    console.error("[seller-payment] Initiation failed", error.message);
    redirect("/vendeur?error=payment");
  }

  const result = data as { reference: string };
  revalidatePath("/vendeur");
  redirect(`/payments/mock/${encodeURIComponent(result.reference)}`);
}

export async function paySellerPoints(formData: FormData) {
  const { supabase } = await requireRole(["admin"]);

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

  const { error } = await supabase.rpc("pay_seller_points", {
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
  const { supabase } = await requireRole(["admin"]);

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

  const { error } = await supabase.rpc("adjust_seller_points", {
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
