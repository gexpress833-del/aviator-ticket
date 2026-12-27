"use server";

import { revalidatePath } from "next/cache";

import { requireRole } from "@/lib/auth/guards";

function textValue(formData: FormData, name: string) {
  return String(formData.get(name) ?? "").trim();
}

export async function upsertWithdrawalMethod(formData: FormData) {
  const { supabase } = await requireRole(["admin"]);

  const methodId = textValue(formData, "method_id");
  const currency = textValue(formData, "currency");
  const label = textValue(formData, "label");
  const providerCode = textValue(formData, "provider_code");
  const instructions = textValue(formData, "instructions");
  const isActive = textValue(formData, "is_active") === "true";
  const minAmount = textValue(formData, "min_amount") || "0";
  const maxAmount = textValue(formData, "max_amount");
  const requiresReference =
    textValue(formData, "requires_reference") === "true";

  if (!["USD", "CDF"].includes(currency) || !label || !providerCode) {
    throw new Error("Devise, libellé et code fournisseur requis.");
  }

  const { error } = await supabase.rpc("admin_upsert_withdrawal_method", {
    p_method_id: methodId || null,
    p_currency: currency,
    p_label: label,
    p_provider_code: providerCode,
    p_instructions: instructions || null,
    p_is_active: isActive,
    p_min_amount: Number(minAmount),
    p_max_amount: maxAmount ? Number(maxAmount) : null,
    p_requires_reference: requiresReference,
  });

  if (error) {
    throw new Error(`Impossible d'enregistrer le moyen : ${error.message}`);
  }

  revalidatePath("/admin/withdrawals");
}

export async function processWithdrawal(formData: FormData) {
  const { supabase } = await requireRole(["admin"]);

  const requestId = textValue(formData, "request_id");
  const action = textValue(formData, "action");
  const reason = textValue(formData, "reason");
  const externalReference = textValue(formData, "external_reference");
  const proofNote = textValue(formData, "proof_note");

  if (!requestId || !action) {
    throw new Error("Demande et action requises.");
  }

  const { error } = await supabase.rpc("admin_process_seller_withdrawal", {
    p_request_id: requestId,
    p_action: action,
    p_reason: reason || null,
    p_external_reference: externalReference || null,
    p_proof_note: proofNote || null,
  });

  if (error) {
    throw new Error(`Impossible de traiter la demande : ${error.message}`);
  }

  revalidatePath("/admin/withdrawals");
  revalidatePath("/vendeur");
}

export async function approveWithdrawalSelection(formData: FormData) {
  const { supabase } = await requireRole(["admin"]);
  const requestIds = formData
    .getAll("request_ids")
    .map((value) => String(value));

  if (requestIds.length === 0) {
    throw new Error("Sélectionnez au moins une demande.");
  }

  const { error } = await supabase.rpc(
    "admin_approve_withdrawal_requests",
    { p_request_ids: requestIds },
  );

  if (error) {
    throw new Error(`Impossible d'approuver la sélection : ${error.message}`);
  }

  revalidatePath("/admin/withdrawals");
  revalidatePath("/vendeur");
}
