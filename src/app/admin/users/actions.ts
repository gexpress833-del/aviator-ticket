"use server";

import { revalidatePath } from "next/cache";

import { requireRole } from "@/lib/auth/guards";
import { createAdminClient } from "@/lib/supabase/admin";

function textValue(formData: FormData, name: string) {
  return String(formData.get(name) ?? "").trim();
}

function normalizeAuthError(error: { message?: string } | null) {
  if (!error?.message) return "Erreur inconnue.";

  const message = error.message.toLowerCase();
  if (
    message.includes("already") ||
    message.includes("exists") ||
    message.includes("unique")
  ) {
    return "Cette adresse e-mail est déjà utilisée.";
  }
  if (
    message.includes("password") ||
    message.includes("weak")
  ) {
    return "Le mot de passe temporaire est trop court ou trop faible.";
  }
  if (message.includes("email")) {
    return "Adresse e-mail invalide.";
  }

  return error.message;
}

export async function createManagedUser(formData: FormData) {
  const { profile } = await requireRole(["admin"]);
  const admin = createAdminClient();

  const email = textValue(formData, "email").toLowerCase();
  const password = textValue(formData, "password");
  const displayName = textValue(formData, "display_name");
  const phone = textValue(formData, "phone");
  const role = textValue(formData, "role");
  const isActive = textValue(formData, "is_active") === "true";
  const maxCash = role === "vendeur"
    ? Number(textValue(formData, "max_unsettled_cash") || "100")
    : 0;

  if (!email) {
    throw new Error("L'adresse e-mail est obligatoire.");
  }
  if (!email.includes("@") || !email.includes(".")) {
    throw new Error("Adresse e-mail invalide.");
  }
  if (password.length < 8) {
    throw new Error("Le mot de passe temporaire doit contenir au moins 8 caractères.");
  }
  if (!["vendeur", "verificateur", "admin"].includes(role)) {
    throw new Error("Rôle invalide.");
  }
  if (!Number.isFinite(maxCash) || maxCash < 0) {
    throw new Error("Le plafond cash doit être positif ou nul.");
  }

  const { data: created, error: createError } =
    await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: {
        display_name: displayName || null,
        phone: phone || null,
        role,
      },
    });

  if (createError) {
    throw new Error(normalizeAuthError(createError));
  }

  const userId = created.user.id;

  const { error: profileError } = await admin
    .from("profiles")
    .upsert({
      id: userId,
      role,
      is_active: isActive,
      display_name: displayName || null,
      phone,
      points_balance: 0,
      max_unsettled_cash: role === "vendeur" ? maxCash : 0,
    });

  if (profileError) {
    const { error: deleteError } =
      await admin.auth.admin.deleteUser(userId);

    if (deleteError) {
      throw new Error(
        `Erreur profil : ${profileError.message}. ` +
        `La suppression automatique du compte Auth a également échoué : ${deleteError.message}`,
      );
    }

    throw new Error(
      `Erreur lors de la création du profil : ${profileError.message}. Le compte Auth a été supprimé.`,
    );
  }

  await admin.from("audit_logs").insert({
    actor_id: profile.id,
    action: "managed_user_created",
    entity_type: "profile",
    entity_id: userId,
    metadata: {
      email,
      role,
      is_active: isActive,
      max_unsettled_cash: role === "vendeur" ? maxCash : 0,
      display_name: displayName || null,
      phone: phone || null,
    },
  });

  revalidatePath("/admin/users");
  revalidatePath("/admin/sellers");
}

export async function setManagedUserActive(formData: FormData) {
  await requireRole(["admin"]);
  const admin = createAdminClient();

  const userId = textValue(formData, "user_id");
  const isActive = textValue(formData, "is_active") === "true";

  if (!userId) {
    throw new Error("Utilisateur invalide.");
  }

  const { error } = await admin
    .from("profiles")
    .update({ is_active: isActive })
    .eq("id", userId);

  if (error) {
    throw new Error(`Impossible de modifier le compte : ${error.message}`);
  }

  revalidatePath("/admin/users");
  revalidatePath("/admin/sellers");
}

export async function resetManagedUserPassword(formData: FormData) {
  await requireRole(["admin"]);
  const admin = createAdminClient();

  const userId = textValue(formData, "user_id");
  const password = textValue(formData, "password");

  if (!userId) {
    throw new Error("Utilisateur invalide.");
  }
  if (password.length < 8) {
    throw new Error("Le nouveau mot de passe doit contenir au moins 8 caractères.");
  }

  const { error } = await admin.auth.admin.updateUserById(userId, {
    password,
  });

  if (error) {
    throw new Error(normalizeAuthError(error));
  }

  revalidatePath("/admin/users");
}

export async function setManagedUserRole(formData: FormData) {
  const { profile } = await requireRole(["admin"]);
  const admin = createAdminClient();

  const userId = textValue(formData, "user_id");
  const role = textValue(formData, "role");
  const maxCash = Number(textValue(formData, "max_unsettled_cash") || "0");
  const cashTicketLimit = Number(
    textValue(formData, "cash_ticket_limit") || "0",
  );

  if (!userId) {
    throw new Error("Utilisateur invalide.");
  }
  if (!["vendeur", "verificateur", "admin"].includes(role)) {
    throw new Error("Rôle invalide.");
  }
  if (!Number.isFinite(maxCash) || maxCash < 0) {
    throw new Error("Le plafond cash doit être positif ou nul.");
  }
  if (!Number.isInteger(cashTicketLimit) || cashTicketLimit < 0) {
    throw new Error("La limite de billets cash doit être un entier positif ou nul.");
  }

  const isSeller = role === "vendeur";
  const { error } = await admin
    .from("profiles")
    .update({
      role,
      max_unsettled_cash: isSeller ? maxCash : 0,
      cash_ticket_limit: isSeller ? cashTicketLimit : 0,
      ...(isSeller ? {} : { points_balance: 0 }),
    })
    .eq("id", userId);

  if (error) {
    throw new Error(`Impossible de modifier le rôle : ${error.message}`);
  }

  await admin.from("audit_logs").insert({
    actor_id: profile.id,
    action: "managed_user_role_updated",
    entity_type: "profile",
    entity_id: userId,
    metadata: {
      role,
      max_unsettled_cash: isSeller ? maxCash : 0,
      cash_ticket_limit: isSeller ? cashTicketLimit : 0,
    },
  });

  revalidatePath("/admin/users");
  revalidatePath("/admin/sellers");
}

export async function setGlobalSellerCashPolicy(formData: FormData) {
  const { profile } = await requireRole(["admin"]);
  const admin = createAdminClient();

  const maxCash = Number(textValue(formData, "default_max_unsettled_cash"));
  const ticketLimit = Number(textValue(formData, "default_cash_ticket_limit"));
  const applyToExisting =
    textValue(formData, "apply_to_existing") === "true";

  if (!Number.isFinite(maxCash) || maxCash < 0) {
    throw new Error("Le plafond cash global doit être positif ou nul.");
  }
  if (!Number.isInteger(ticketLimit) || ticketLimit < 0) {
    throw new Error("La limite globale de billets cash doit être un entier positif ou nul.");
  }

  const { error } = await admin.rpc("set_seller_cash_policy", {
    p_default_max_unsettled_cash: maxCash,
    p_default_cash_ticket_limit: ticketLimit,
    p_apply_to_existing_sellers: applyToExisting,
  });

  if (error) {
    throw new Error(`Impossible de modifier la politique vendeur : ${error.message}`);
  }

  void profile;
  revalidatePath("/admin/users");
  revalidatePath("/admin/sellers");
}
