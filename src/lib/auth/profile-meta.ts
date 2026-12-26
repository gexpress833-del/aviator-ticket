import type { ProfileRole } from "@/lib/auth/guards";

export const profileRoleLabels: Record<ProfileRole, string> = {
  admin: "Administrateur",
  vendeur: "Vendeur",
  verificateur: "Vérificateur",
};

export const profileRoleDescriptions: Record<ProfileRole, string> = {
  admin: "Administration des événements et de la billetterie.",
  vendeur: "Gestion des ventes et du portefeuille vendeur.",
  verificateur: "Vérification des billets à l’entrée des événements.",
};

export const profileWorkspacePaths: Record<ProfileRole, string> = {
  admin: "/admin",
  vendeur: "/vendeur",
  verificateur: "/scan",
};
