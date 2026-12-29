"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { requireRole } from "@/lib/auth/guards";
import { createAdminClient } from "@/lib/supabase/admin";
import { assertMockPaymentsAvailable } from "@/lib/payments/payment-config";
import { getRealFlexPayMode } from "@/lib/payments/flexpay-real";
import { initiateSellerRealPayment } from "@/lib/payments/real-payments";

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
  const currency = textValue(formData, "currency");
  const buyerName = textValue(formData, "buyer_name");
  const buyerPhone = textValue(formData, "buyer_phone");

  if (
    !tierId
    || !["USD", "CDF"].includes(currency)
    || !buyerName
    || !buyerPhone
  ) {
    redirect("/vendeur?error=payment");
  }

  if (getRealFlexPayMode() === "sandbox") {
    const { data, error } = await supabase.rpc(
      "initiate_multicurrency_mock_seller_payment",
      {
        p_tier_id: tierId,
        p_currency: currency,
        p_buyer_name: buyerName,
        p_buyer_phone: buyerPhone,
      },
    );
    if (error) {
      console.error("[seller-payment] FlexPay initiation failed", error.message);
      redirect("/vendeur?error=payment");
    }
    const result = data as {
      reference: string;
      ticket_id: string;
      ticket_code: string;
      currency: "USD" | "CDF";
      total_price: string;
    };
    const real = await initiateSellerRealPayment({
      reference: result.reference,
      ticketId: result.ticket_id,
      ticketCode: result.ticket_code,
      currency: result.currency,
      totalPrice: result.total_price,
      buyerName,
      buyerPhone,
    });
    revalidatePath("/vendeur");
    if (real.providerUrl) {
      redirect(real.providerUrl);
    }
    redirect(`/payments/flexpay/${encodeURIComponent(real.reference)}`);
  }

  assertMockPaymentsAvailable();
  const { data, error } = await supabase.rpc(
    "initiate_multicurrency_mock_seller_payment",
    {
      p_tier_id: tierId,
      p_currency: currency,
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

export async function submitSellerWithdrawal(formData: FormData) {
  const { supabase } = await requireRole(["vendeur"]);
  const currency = textValue(formData, "currency");
  const methodId = textValue(formData, "payout_method_id");
  const amountText = textValue(formData, "amount");
  const recipientName = textValue(formData, "recipient_name");
  const recipientAccount = textValue(formData, "recipient_account");

  if (
    !["USD", "CDF"].includes(currency)
    || !methodId
    || !amountText
    || !recipientName
    || !recipientAccount
  ) {
    redirect("/vendeur?error=withdrawal");
  }

  const amount = Number(amountText);
  if (!Number.isFinite(amount) || amount <= 0) {
    redirect("/vendeur?error=withdrawal");
  }

  const { data: method, error: methodError } = await supabase
    .from("seller_withdrawal_methods")
    .select("currency, is_active, min_amount, max_amount")
    .eq("id", methodId)
    .maybeSingle();

  if (
    methodError
    || !method
    || !method.is_active
    || method.currency !== currency
    || amount < Number(method.min_amount)
    || (
      method.max_amount != null
      && amount > Number(method.max_amount)
    )
  ) {
    redirect("/vendeur?error=withdrawal");
  }

  const idempotencyKey =
    `withdrawal:${crypto.randomUUID()}`;
  const { error } = await supabase.rpc("submit_seller_withdrawal", {
    p_currency: currency,
    p_payout_method_id: methodId,
    p_amount: amount,
    p_recipient_details: {
      recipient_name: recipientName,
      recipient_account: recipientAccount,
    },
    p_idempotency_key: idempotencyKey,
  });

  if (error) {
    console.error("[seller-withdrawal] Submission failed", error.message);
    redirect("/vendeur?error=withdrawal");
  }

  revalidatePath("/vendeur");
  redirect("/vendeur");
}
