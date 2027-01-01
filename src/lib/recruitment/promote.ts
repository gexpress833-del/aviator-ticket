import "server-only";

import { createHash, randomBytes } from "node:crypto";

import { RECRUITMENT_INVITE_TTL_HOURS } from "@/lib/recruitment/constants";
import { isMissingRecruitmentSchemaError } from "@/lib/recruitment/schema";
import { formatFullName, normalizePhone } from "@/lib/recruitment/validation";
import { createAdminClient } from "@/lib/supabase/admin";

export class RecruitmentActionError extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "RecruitmentActionError";
    this.status = status;
    this.code = code;
  }
}

type ApplicationRecord = {
  id: string;
  status: string;
  email: string;
  phone: string;
  first_name: string;
  post_name: string;
  last_name: string;
  birth_date: string;
  province: string;
  city: string;
  commune: string;
  physical_address: string;
  education_level: string;
  promoted_user_id: string | null;
};

type DocumentRecord = {
  document_type: string;
  cloudinary_public_id: string;
  cloudinary_version: number | null;
  cloudinary_format: string | null;
};

export type PromotionResult = {
  activationUrl: string;
  expiresAt: string;
  userId: string;
  inviteId: string;
  existingInviteCount: number;
};

function hashInviteToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

async function findAuthUserByEmail(
  admin: ReturnType<typeof createAdminClient>,
  email: string,
) {
  const normalized = email.trim().toLowerCase();
  for (let page = 1; page <= 10; page += 1) {
    const { data, error } = await admin.auth.admin.listUsers({
      page,
      perPage: 1000,
    });
    if (error) {
      throw new RecruitmentActionError(
        500,
        "auth_lookup_failed",
        "Impossible de vérifier les comptes existants. Réessaie.",
      );
    }
    const users = data?.users ?? [];
    const match = users.find(
      (user) => (user.email ?? "").trim().toLowerCase() === normalized,
    );
    if (match) return match;
    if (users.length < 1000) return null;
  }
  return null;
}

export async function promoteApplicationToSeller(input: {
  applicationId: string;
  adminId: string;
  origin: string;
}): Promise<PromotionResult> {
  const admin = createAdminClient();
  const { applicationId, adminId, origin } = input;

  const { data: applicationData, error: applicationError } = await admin
    .from("ambassador_applications")
    .select(
      "id, status, email, phone, first_name, post_name, last_name, birth_date, province, city, commune, physical_address, education_level, promoted_user_id",
    )
    .eq("id", applicationId)
    .maybeSingle();

  if (applicationError) {
    if (isMissingRecruitmentSchemaError(applicationError)) {
      throw new RecruitmentActionError(
        503,
        "schema_missing",
        "Le module de recrutement n’est pas encore activé en base de données.",
      );
    }
    console.error("[recruitment-promote] Application lookup failed", applicationError.code);
    throw new RecruitmentActionError(
      500,
      "application_lookup_failed",
      "Impossible de charger la candidature.",
    );
  }
  if (!applicationData) {
    throw new RecruitmentActionError(404, "application_not_found", "Candidature introuvable.");
  }
  const application = applicationData as ApplicationRecord;

  if (!["accepted", "promoted"].includes(application.status)) {
    throw new RecruitmentActionError(
      409,
      "application_not_accepted",
      "Seule une candidature acceptée peut être promue vendeur.",
    );
  }

  let userId = application.promoted_user_id;
  const wasAlreadyPromoted = Boolean(application.promoted_user_id);

  if (!userId) {
    const { data: documentsData, error: documentsError } = await admin
      .from("application_documents")
      .select(
        "document_type, cloudinary_public_id, cloudinary_version, cloudinary_format",
      )
      .eq("application_id", applicationId);
    if (documentsError) {
      console.error("[recruitment-promote] Documents lookup failed", documentsError.code);
      throw new RecruitmentActionError(
        500,
        "documents_lookup_failed",
        "Impossible de charger les documents de la candidature.",
      );
    }
    const documents = (documentsData ?? []) as DocumentRecord[];
    const byType = new Map(documents.map((doc) => [doc.document_type, doc]));
    const passport = byType.get("passport_photo");
    if (
      !passport
      || !byType.get("elector_card_front")
      || !byType.get("elector_card_back")
    ) {
      throw new RecruitmentActionError(
        409,
        "documents_missing",
        "Les documents de cette candidature sont incomplets ou ont été supprimés après 30 jours. La promotion est impossible.",
      );
    }

    const normalizedPhone = normalizePhone(application.phone);
    if (!normalizedPhone) {
      throw new RecruitmentActionError(
        409,
        "invalid_phone",
        "Le numéro WhatsApp de la candidature est invalide.",
      );
    }

    const { data: existingProfiles, error: profilesError } = await admin
      .from("profiles")
      .select("id, phone");
    if (profilesError) {
      console.error("[recruitment-promote] Profiles lookup failed", profilesError.code);
      throw new RecruitmentActionError(
        500,
        "profiles_lookup_failed",
        "Impossible de vérifier les comptes existants.",
      );
    }
    const phoneTaken = (existingProfiles ?? []).some(
      (profile) => normalizePhone(profile.phone) === normalizedPhone,
    );
    if (phoneTaken) {
      throw new RecruitmentActionError(
        409,
        "phone_taken",
        "Ce numéro WhatsApp est déjà associé à un compte de l’équipe.",
      );
    }

    const existingAuthUser = await findAuthUserByEmail(admin, application.email);
    if (existingAuthUser) {
      throw new RecruitmentActionError(
        409,
        "email_taken",
        "Cette adresse e-mail est déjà associée à un compte. Modifie l’e-mail ou contacte l’administrateur technique.",
      );
    }

    const fullName = formatFullName({
      lastName: application.last_name,
      postName: application.post_name,
      firstName: application.first_name,
    });
    const { data: created, error: createError } = await admin.auth.admin.createUser({
      email: application.email,
      email_confirm: true,
      user_metadata: {
        display_name: fullName,
        recruited_ambassador: true,
      },
    });
    if (createError || !created.user) {
      const message = (createError?.message ?? "").toLowerCase();
      if (message.includes("already") || message.includes("exists") || message.includes("registered")) {
        throw new RecruitmentActionError(
          409,
          "email_taken",
          "Cette adresse e-mail est déjà associée à un compte.",
        );
      }
      console.error("[recruitment-promote] Auth user creation failed", createError?.code);
      throw new RecruitmentActionError(
        500,
        "auth_create_failed",
        "Impossible de créer le compte vendeur. Réessaie.",
      );
    }
    userId = created.user.id;

    const { error: profileUpdateError } = await admin
      .from("profiles")
      .update({
        role: "vendeur",
        is_active: false,
        display_name: fullName,
        phone: normalizedPhone,
        first_name: application.first_name,
        post_name: application.post_name,
        last_name: application.last_name,
        birth_date: application.birth_date,
        province: application.province,
        city: application.city,
        commune: application.commune,
        physical_address: application.physical_address,
        education_level: application.education_level,
        avatar_public_id: passport.cloudinary_public_id,
        avatar_version: passport.cloudinary_version ?? 1,
        avatar_format: passport.cloudinary_format ?? "jpg",
      })
      .eq("id", userId);

    if (profileUpdateError) {
      console.error(
        "[recruitment-promote] Profile update failed",
        profileUpdateError.code,
        "user",
        userId,
      );
      throw new RecruitmentActionError(
        500,
        "profile_update_failed",
        "Le compte Auth a été créé mais la fiche vendeur n’a pas pu être complétée. Contacte l’administrateur technique avant de réessayer.",
      );
    }

    const { error: linkError } = await admin
      .from("ambassador_applications")
      .update({
        promoted_user_id: userId,
        promoted_at: new Date().toISOString(),
        status: "promoted",
      })
      .eq("id", applicationId);
    if (linkError) {
      console.error("[recruitment-promote] Application link failed", linkError.code);
      throw new RecruitmentActionError(
        500,
        "application_link_failed",
        "Le compte vendeur a été créé mais la candidature n’a pas pu être liée. Contacte l’administrateur technique.",
      );
    }
  } else {
    const { data: profile, error: profileError } = await admin
      .from("profiles")
      .select("id, role, is_active")
      .eq("id", userId)
      .maybeSingle();
    if (profileError) {
      console.error("[recruitment-promote] Promoted profile lookup failed", profileError.code);
      throw new RecruitmentActionError(
        500,
        "profile_lookup_failed",
        "Impossible de vérifier le compte vendeur existant.",
      );
    }
    if (!profile) {
      throw new RecruitmentActionError(
        409,
        "promoted_profile_missing",
        "Le compte vendeur lié à cette candidature est introuvable. Contacte l’administrateur technique.",
      );
    }
    if (profile.is_active) {
      throw new RecruitmentActionError(
        409,
        "already_active",
        "Ce compte vendeur est déjà activé. Utilise la réinitialisation de mot de passe si l’ambassadeur a perdu son accès.",
      );
    }
    if (application.status !== "promoted") {
      await admin
        .from("ambassador_applications")
        .update({ status: "promoted" })
        .eq("id", applicationId);
    }
  }

  const nowIso = new Date().toISOString();
  const { data: revokedInvites, error: revokeError } = await admin
    .from("seller_invites")
    .update({ revoked_at: nowIso })
    .eq("application_id", applicationId)
    .is("used_at", null)
    .is("revoked_at", null)
    .select("id");
  if (revokeError) {
    console.error("[recruitment-promote] Invite revoke failed", revokeError.code);
  }

  const token = randomBytes(32).toString("base64url");
  const tokenHash = hashInviteToken(token);
  const expiresAt = new Date(
    Date.now() + RECRUITMENT_INVITE_TTL_HOURS * 60 * 60_000,
  ).toISOString();

  const { data: invite, error: inviteError } = await admin
    .from("seller_invites")
    .insert({
      application_id: applicationId,
      user_id: userId,
      email: application.email,
      token_hash: tokenHash,
      expires_at: expiresAt,
      created_by: adminId,
    })
    .select("id, expires_at")
    .single();

  if (inviteError || !invite) {
    console.error("[recruitment-promote] Invite insert failed", inviteError?.code);
    throw new RecruitmentActionError(
      500,
      "invite_create_failed",
      "Le compte vendeur existe, mais le lien d’activation n’a pas pu être généré. Réessaie la régénération.",
    );
  }

  await admin.from("audit_logs").insert({
    actor_id: adminId,
    action: wasAlreadyPromoted
      ? "recruitment_activation_link_regenerated"
      : "recruitment_ambassador_promoted",
    entity_type: "ambassador_application",
    entity_id: applicationId,
    metadata: {
      user_id: userId,
      invite_id: invite.id,
      expires_at: invite.expires_at,
      revoked_invites: (revokedInvites ?? []).length,
    },
  });

  const activationUrl = new URL("/activation-vendeur", origin);
  activationUrl.searchParams.set("token", token);

  return {
    activationUrl: activationUrl.toString(),
    expiresAt: invite.expires_at,
    userId,
    inviteId: invite.id,
    existingInviteCount: (revokedInvites ?? []).length,
  };
}
