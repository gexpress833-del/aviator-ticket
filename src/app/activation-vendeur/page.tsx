import Link from "next/link";
import {
  ArrowLeft,
  CheckCircle2,
  Clock3,
  KeyRound,
  LockKeyhole,
  ShieldCheck,
  TriangleAlert,
} from "lucide-react";

import { PasswordVisibilityInput } from "@/components/auth/password-visibility-input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { inspectSellerInvite, type InviteState } from "@/lib/recruitment/activation";

import { activateSellerAccount } from "./actions";

export const metadata = {
  title: "Activation de mon compte vendeur | Aviator Music",
  description: "Active ton compte vendeur Aviator Music et définis ton mot de passe.",
  robots: { index: false, follow: false },
};

type ActivationPageProps = {
  searchParams: Promise<{ token?: string; error?: string }>;
};

const ERROR_MESSAGES: Record<string, string> = {
  invalid: "Ce lien d’activation est invalide.",
  expired: "Ce lien d’activation a expiré. Demande un nouveau lien à l’équipe Aviator Music.",
  used: "Ce lien d’activation a déjà été utilisé. Connecte-toi avec ton mot de passe.",
  revoked: "Ce lien d’activation a été remplacé par un lien plus récent. Utilise le dernier lien reçu.",
  already_active:
    "Ton compte vendeur est déjà activé. Connecte-toi ou utilise « Mot de passe oublié » si nécessaire.",
  unavailable: "L’activation est momentanément indisponible. Réessaie dans quelques minutes.",
  password_length: "Le mot de passe doit contenir entre 8 et 128 caractères.",
  password_mismatch: "Les deux mots de passe ne correspondent pas.",
  password_weak:
    "Choisis un mot de passe plus solide : au moins 8 caractères, avec des lettres et des chiffres, sans reprendre ton adresse e-mail.",
  rate_limited: "Trop de tentatives. Patiente quelques minutes puis réessaie.",
  update_failed: "L’activation a échoué. Vérifie le lien reçu puis réessaie.",
};

function stateContent(state: InviteState): {
  title: string;
  message: string;
  tone: "warning" | "info";
} | null {
  switch (state.state) {
    case "ready":
      return null;
    case "invalid":
      return {
        title: "Lien d’activation invalide",
        message:
          "Ce lien est incomplet ou ne correspond à aucune invitation en cours. Vérifie que tu as copié le lien entier reçu de l’équipe Aviator Music.",
        tone: "warning",
      };
    case "expired":
      return {
        title: "Lien d’activation expiré",
        message:
          "Ce lien d’activation n’est plus valide. Demande à l’équipe Aviator Music de générer un nouveau lien depuis ton dossier de candidature.",
        tone: "warning",
      };
    case "used":
      return {
        title: "Lien déjà utilisé",
        message:
          "Ce lien d’activation a déjà servi à activer un compte. Connecte-toi avec ton adresse e-mail et ton mot de passe.",
        tone: "info",
      };
    case "revoked":
      return {
        title: "Lien remplacé",
        message:
          "Un lien d’activation plus récent a été généré pour ton compte. Utilise uniquement le dernier lien transmis par Aviator Music.",
        tone: "warning",
      };
    case "already_active":
      return {
        title: "Compte déjà activé",
        message:
          "Ton compte vendeur est déjà actif. Tu peux te connecter dès maintenant ou réinitialiser ton mot de passe si tu l’as oublié.",
        tone: "info",
      };
    case "unavailable":
      return {
        title: "Activation momentanément indisponible",
        message:
          "Le service d’activation ne répond pas pour le moment. Réessaie dans quelques minutes.",
        tone: "warning",
      };
  }
}

export default async function SellerActivationPage({ searchParams }: ActivationPageProps) {
  const { token, error } = await searchParams;
  const state = await inspectSellerInvite(typeof token === "string" ? token : null);
  const stateInfo = stateContent(state);
  const errorMessage = error ? ERROR_MESSAGES[error] ?? ERROR_MESSAGES.update_failed : null;

  return (
    <main className="relative isolate flex min-h-screen items-center justify-center overflow-hidden bg-[#11110f] px-4 py-20 text-white sm:px-6">
      <div
        aria-hidden="true"
        className="absolute -left-40 top-[-8rem] size-[30rem] rounded-full bg-red-600/20 blur-[120px]"
      />
      <div
        aria-hidden="true"
        className="absolute -right-40 bottom-[-10rem] size-[34rem] rounded-full bg-amber-400/15 blur-[130px]"
      />

      <Link
        href="/"
        className="absolute left-4 top-5 z-20 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.06] px-4 py-2 text-sm font-medium text-zinc-300 backdrop-blur-md transition hover:border-white/20 hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-amber-300 sm:left-6 sm:top-6"
      >
        <ArrowLeft aria-hidden="true" className="size-4" />
        Retour au site
      </Link>

      <section className="relative w-full max-w-lg rounded-[2rem] border border-white/10 bg-[#f8f6f0] p-6 text-zinc-950 shadow-[0_30px_100px_rgba(0,0,0,0.45)] sm:p-10">
        {state.state === "ready" ? (
          <>
            <span className="flex size-12 items-center justify-center rounded-2xl bg-amber-100 text-amber-900">
              <KeyRound aria-hidden="true" className="size-6" />
            </span>
            <p className="mt-7 text-xs font-black uppercase tracking-[0.2em] text-red-700">
              Ambassadeur Aviator Music
            </p>
            <h1 className="mt-3 text-3xl font-black tracking-[-0.04em] sm:text-4xl">
              Active ton compte vendeur
            </h1>
            <p className="mt-3 text-sm leading-6 text-zinc-600">
              Bienvenue dans l’équipe ! Définis le mot de passe qui te permettra de te connecter à
              ton espace vendeur. Ton profil reprend automatiquement les informations et la photo
              passeport de ta candidature.
            </p>
            <div className="mt-5 rounded-2xl border border-zinc-200 bg-white px-4 py-3 text-sm">
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-zinc-500">
                Adresse e-mail du compte
              </p>
              <p className="mt-1 break-all font-semibold text-zinc-900">{state.email}</p>
              <p className="mt-2 flex items-center gap-1.5 text-xs text-zinc-500">
                <Clock3 aria-hidden="true" className="size-3.5" />
                Lien valable jusqu’au{" "}
                {new Date(state.expiresAt).toLocaleString("fr-FR", {
                  dateStyle: "long",
                  timeStyle: "short",
                })}
              </p>
            </div>

            {errorMessage ? (
              <p
                role="alert"
                className="mt-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm leading-6 text-rose-800"
              >
                {errorMessage}
              </p>
            ) : null}

            <form action={activateSellerAccount} className="mt-6 grid gap-5">
              <input type="hidden" name="token" value={typeof token === "string" ? token : ""} />
              <div className="grid gap-2">
                <Label htmlFor="activation-password" className="text-sm font-semibold text-zinc-800">
                  Nouveau mot de passe
                </Label>
                <div className="relative">
                  <LockKeyhole
                    aria-hidden="true"
                    className="pointer-events-none absolute left-3.5 top-1/2 z-10 size-4 -translate-y-1/2 text-zinc-400"
                  />
                  <PasswordVisibilityInput
                    id="activation-password"
                    name="password"
                    autoComplete="new-password"
                    minLength={8}
                    placeholder="8 caractères minimum"
                    className="h-12 rounded-xl border-zinc-200 bg-white pl-11 text-sm shadow-sm focus-visible:border-amber-500 focus-visible:ring-amber-500/20"
                  />
                </div>
                <p className="text-xs leading-5 text-zinc-500">
                  Au moins 8 caractères, avec des lettres et des chiffres.
                </p>
              </div>
              <div className="grid gap-2">
                <Label
                  htmlFor="activation-confirm-password"
                  className="text-sm font-semibold text-zinc-800"
                >
                  Confirmer le mot de passe
                </Label>
                <div className="relative">
                  <LockKeyhole
                    aria-hidden="true"
                    className="pointer-events-none absolute left-3.5 top-1/2 z-10 size-4 -translate-y-1/2 text-zinc-400"
                  />
                  <PasswordVisibilityInput
                    id="activation-confirm-password"
                    name="confirm_password"
                    autoComplete="new-password"
                    minLength={8}
                    placeholder="Saisis-le à nouveau"
                    className="h-12 rounded-xl border-zinc-200 bg-white pl-11 text-sm shadow-sm focus-visible:border-amber-500 focus-visible:ring-amber-500/20"
                  />
                </div>
              </div>
              <Button
                type="submit"
                className="mt-1 h-12 w-full justify-between rounded-xl bg-zinc-950 px-5 text-white shadow-lg shadow-zinc-900/10 transition hover:bg-zinc-800"
              >
                <span>Activer mon compte et accéder à mon espace</span>
                <CheckCircle2 aria-hidden="true" className="size-4" />
              </Button>
            </form>

            <p className="mt-7 flex items-start gap-2 border-t border-zinc-200 pt-5 text-xs leading-5 text-zinc-500">
              <ShieldCheck
                aria-hidden="true"
                className="mt-0.5 size-4 shrink-0 text-emerald-700"
              />
              Ce lien est unique, temporaire et utilisable une seule fois. Ne le partage avec
              personne.
            </p>
          </>
        ) : stateInfo ? (
          <>
            <span
              className={`flex size-12 items-center justify-center rounded-2xl ${
                stateInfo.tone === "warning"
                  ? "bg-amber-100 text-amber-900"
                  : "bg-emerald-100 text-emerald-800"
              }`}
            >
              {stateInfo.tone === "warning" ? (
                <TriangleAlert aria-hidden="true" className="size-6" />
              ) : (
                <CheckCircle2 aria-hidden="true" className="size-6" />
              )}
            </span>
            <p className="mt-7 text-xs font-black uppercase tracking-[0.2em] text-red-700">
              Activation vendeur
            </p>
            <h1 className="mt-3 text-3xl font-black tracking-[-0.04em] sm:text-4xl">
              {stateInfo.title}
            </h1>
            <p className="mt-3 text-sm leading-6 text-zinc-600">{stateInfo.message}</p>
            {errorMessage ? (
              <p
                role="alert"
                className="mt-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm leading-6 text-rose-800"
              >
                {errorMessage}
              </p>
            ) : null}
            <div className="mt-7 flex flex-wrap gap-3">
              <Link
                href="/login"
                className="inline-flex h-11 items-center gap-2 rounded-xl bg-zinc-950 px-5 text-sm font-semibold text-white transition hover:bg-zinc-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500"
              >
                Se connecter
              </Link>
              {state.state === "already_active" || state.state === "used" ? (
                <Link
                  href="/forgot-password"
                  className="inline-flex h-11 items-center gap-2 rounded-xl border border-zinc-200 bg-white px-5 text-sm font-semibold text-zinc-700 transition hover:bg-zinc-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500"
                >
                  Mot de passe oublié
                </Link>
              ) : (
                <Link
                  href="/"
                  className="inline-flex h-11 items-center gap-2 rounded-xl border border-zinc-200 bg-white px-5 text-sm font-semibold text-zinc-700 transition hover:bg-zinc-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500"
                >
                  Retour à l’accueil
                </Link>
              )}
            </div>
          </>
        ) : null}
      </section>
    </main>
  );
}
