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

  if (!userId) {
    throw new Error("Utilisateur invalide.");
  }
  if (!["vendeur", "verificateur", "admin"].includes(role)) {
    throw new Error("Rôle invalide.");
  }
  const { error } = await admin
    .from("profiles")
    .update({
      role,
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
    metadata: { role },
  });

  revalidatePath("/admin/users");
  revalidatePath("/admin/sellers");
}
