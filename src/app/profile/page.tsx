import { Suspense } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowLeft,
  CheckCircle2,
  IdCard,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import { io } from "next/cache";

import { LogoutButton } from "@/components/auth/logout-button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { requireAuth } from "@/lib/auth/guards";
import {
  profileRoleDescriptions,
  profileRoleLabels,
  profileWorkspacePaths,
} from "@/lib/auth/profile-meta";
import { EDUCATION_LEVELS } from "@/lib/recruitment/constants";
import { updateOwnProfile } from "./actions";

type ProfilePageProps = {
  searchParams: Promise<{
    updated?: string;
    error?: string;
  }>;
};

export default function ProfilePage({ searchParams }: ProfilePageProps) {
  return (
    <main className="min-h-screen bg-[#f7f5f0] text-zinc-950">
      <Suspense
        fallback={
          <div className="min-h-screen">
            <header className="border-b border-zinc-200/80 bg-white">
              <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3 sm:px-6 lg:px-8">
                <div className="h-10 w-48 animate-pulse rounded-xl bg-zinc-100" />
                <div className="h-10 w-36 animate-pulse rounded-xl bg-zinc-100" />
              </div>
            </header>
            <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
              <div className="h-72 animate-pulse rounded-3xl bg-white" />
            </div>
          </div>
        }
      >
        <ProfileContent searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function ProfileContent({ searchParams }: ProfilePageProps) {
  await io();
  const feedback = await searchParams;
  const { user, profile } = await requireAuth();
  const profileName =
    profile.display_name?.trim() || user.email?.split("@")[0] || "Utilisateur";
  const initials = profileName
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join("");
  const roleLabel = profileRoleLabels[profile.role];
  const ambassadorRows: Array<{ label: string; value: string | null | undefined }> = [
    { label: "Nom", value: profile.last_name },
    { label: "Postnom", value: profile.post_name },
    { label: "Prénom", value: profile.first_name },
    {
      label: "Date de naissance",
      value: profile.birth_date
        ? (() => {
            const date = new Date(`${profile.birth_date}T00:00:00Z`);
            return Number.isNaN(date.getTime())
              ? profile.birth_date
              : date.toLocaleDateString("fr-FR", { dateStyle: "long", timeZone: "UTC" });
          })()
        : null,
    },
    { label: "WhatsApp", value: profile.phone },
    { label: "Province", value: profile.province },
    { label: "Ville / territoire", value: profile.city },
    { label: "Commune", value: profile.commune },
    { label: "Quartier / adresse physique", value: profile.physical_address },
    {
      label: "Niveau d’études",
      value:
        EDUCATION_LEVELS.find((level) => level.value === profile.education_level)?.label ??
        profile.education_level,
    },
  ];
  const hasAmbassadorInfo =
    profile.role === "vendeur" &&
    ambassadorRows.some((row) => Boolean(row.value && row.value.trim()));

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-zinc-200/80 bg-white/95 backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6 lg:px-8">
          <Link
            href="/"
            className="flex shrink-0 items-center gap-3 rounded-xl focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-amber-500"
          >
            <Image
              src="/logo.jpg"
              alt=""
              width={96}
              height={96}
              className="size-10 rounded-xl object-cover shadow-sm"
            />
            <span className="leading-none">
              <span className="block text-sm font-black tracking-[0.14em]">
                AVIATOR <span className="text-red-700">MUSIC</span>
              </span>
              <span className="mt-1.5 block text-[9px] font-semibold uppercase tracking-[0.2em] text-zinc-500">
                Mon compte
              </span>
            </span>
          </Link>
          <Link
            href={profileWorkspacePaths[profile.role]}
            className="inline-flex h-10 items-center gap-2 rounded-xl border border-zinc-200 bg-white px-3 text-xs font-semibold text-zinc-700 transition hover:bg-zinc-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500 sm:px-4 sm:text-sm"
          >
            <ArrowLeft aria-hidden="true" className="size-4" />
            <span className="hidden sm:inline">Retour à mon espace</span>
            <span className="sm:hidden">Mon espace</span>
          </Link>
        </div>
      </header>

      <div className="mx-auto max-w-7xl space-y-8 px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-amber-800">
              Compte personnel
            </p>
            <h1 className="mt-2 text-3xl font-black tracking-[-0.045em] text-zinc-950 sm:text-4xl">
              Profil utilisateur
            </h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-zinc-600">
              Consultez les informations de votre compte et gérez votre accès à
              la billetterie Aviator Music.
            </p>
          </div>
          <span className="inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-800">
            <CheckCircle2 aria-hidden="true" className="size-4" />
            Compte actif
          </span>
        </div>

        <div className="grid gap-6 lg:grid-cols-[0.85fr_1.5fr]">
          <section className="relative isolate overflow-hidden rounded-3xl bg-gradient-to-br from-[#171511] via-[#211814] to-[#5a211a] p-6 text-white shadow-xl shadow-zinc-900/10 sm:p-8">
            <div
              aria-hidden="true"
              className="absolute -right-20 -top-24 size-64 rounded-full border border-white/10 bg-white/[0.04]"
            />
            <div className="relative">
              {profile.avatar_public_id ? (
                <Image
                  src="/api/profile/avatar"
                  alt={`Photo de profil de ${profileName}`}
                  width={96}
                  height={96}
                  unoptimized
                  className="size-24 rounded-3xl border border-white/15 object-cover shadow-lg shadow-black/20"
                />
              ) : (
                <span className="flex size-20 items-center justify-center rounded-3xl bg-gradient-to-br from-amber-300 to-red-600 text-2xl font-black text-zinc-950 shadow-lg shadow-black/20">
                  {initials || "U"}
                </span>
              )}
              <h2 className="mt-6 break-words text-2xl font-black tracking-tight">
                {profileName}
              </h2>
              <p className="mt-2 break-all text-sm text-zinc-300">
                {user.email || "Adresse e-mail non renseignée"}
              </p>
              <span className="mt-5 inline-flex rounded-full border border-amber-200/20 bg-amber-300/10 px-3 py-1.5 text-xs font-bold text-amber-100">
                {roleLabel}
              </span>
              <p className="mt-5 text-sm leading-6 text-zinc-300">
                {profileRoleDescriptions[profile.role]}
              </p>
            </div>
          </section>

          <div className="space-y-6">
            {feedback.updated === "1" ? (
              <div
                role="status"
                className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800"
              >
                Vos informations ont été mises à jour.
              </div>
            ) : null}
            {feedback.error ? (
              <div
                role="alert"
                className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-800"
              >
                {feedback.error === "name"
                  ? "Le nom affiché est obligatoire."
                  : feedback.error === "name_length"
                    ? "Le nom affiché ne peut pas dépasser 100 caractères."
                    : feedback.error === "phone_length"
                      ? "Le numéro de téléphone ne peut pas dépasser 30 caractères."
                      : feedback.error === "phone_invalid"
                        ? "Le numéro de téléphone doit être un numéro congolais valide (ex. +243 81 234 5678)."
                        : feedback.error === "phone_taken"
                          ? "Ce numéro de téléphone est déjà associé à un autre compte de l’équipe."
                          : "La mise à jour a échoué. Veuillez réessayer."}
              </div>
            ) : null}

            <section
              aria-labelledby="profile-information-heading"
              className="rounded-3xl border border-zinc-200/80 bg-white p-5 shadow-sm sm:p-6"
            >
              <div className="flex items-center gap-3">
                <span className="flex size-10 items-center justify-center rounded-xl bg-amber-100 text-amber-900">
                  <UserRound aria-hidden="true" className="size-5" />
                </span>
                <div>
                  <h2
                    id="profile-information-heading"
                    className="font-bold text-zinc-900"
                  >
                    Informations personnelles
                  </h2>
                  <p className="mt-0.5 text-xs text-zinc-500">
                    Informations associées à votre compte
                  </p>
                </div>
              </div>
              <form
                action={updateOwnProfile}
                className="mt-5 grid gap-4 sm:grid-cols-2"
              >
                <div className="grid gap-2">
                  <Label htmlFor="profile-display-name">Nom affiché</Label>
                  <Input
                    id="profile-display-name"
                    name="display_name"
                    autoComplete="name"
                    defaultValue={profile.display_name ?? ""}
                    maxLength={100}
                    className="h-11 rounded-xl border-zinc-200 bg-zinc-50"
                    required
                  />
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="profile-phone">Téléphone</Label>
                  <Input
                    id="profile-phone"
                    name="phone"
                    type="tel"
                    autoComplete="tel"
                    defaultValue={profile.phone ?? ""}
                    maxLength={30}
                    className="h-11 rounded-xl border-zinc-200 bg-zinc-50"
                  />
                </div>
                <div className="grid gap-2 sm:col-span-2">
                  <Label htmlFor="profile-email">Adresse e-mail</Label>
                  <Input
                    id="profile-email"
                    type="email"
                    value={user.email ?? ""}
                    className="h-11 rounded-xl border-zinc-200 bg-zinc-100 text-zinc-500"
                    readOnly
                  />
                  <p className="text-xs leading-5 text-zinc-500">
                    L&apos;adresse e-mail de connexion ne peut pas être modifiée
                    depuis cette page.
                  </p>
                </div>
                <div className="sm:col-span-2">
                  <Button
                    type="submit"
                    className="h-11 rounded-xl bg-zinc-950 px-5 text-white hover:bg-zinc-800"
                  >
                    Enregistrer les modifications
                  </Button>
                </div>
              </form>
            </section>

            {hasAmbassadorInfo ? (
              <section
                aria-labelledby="profile-ambassador-heading"
                className="rounded-3xl border border-zinc-200/80 bg-white p-5 shadow-sm sm:p-6"
              >
                <div className="flex items-center gap-3">
                  <span className="flex size-10 items-center justify-center rounded-xl bg-amber-100 text-amber-900">
                    <IdCard aria-hidden="true" className="size-5" />
                  </span>
                  <div>
                    <h2
                      id="profile-ambassador-heading"
                      className="font-bold text-zinc-900"
                    >
                      Profil Ambassadeur
                    </h2>
                    <p className="mt-0.5 text-xs text-zinc-500">
                      Informations reprises de ta candidature Aviator Music
                    </p>
                  </div>
                </div>
                <p className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs leading-5 text-amber-950">
                  Ta photo passeport est utilisée comme photo de profil de ton compte vendeur.
                  Ces informations sont gérées par l’équipe Aviator Music : demande-lui toute
                  correction nécessaire.
                </p>
                <dl className="mt-4 grid gap-3 sm:grid-cols-2">
                  {ambassadorRows.map((row) =>
                    row.value && row.value.trim() ? (
                      <div key={row.label} className="rounded-2xl bg-zinc-50 px-4 py-3">
                        <dt className="text-[11px] font-bold uppercase tracking-[0.12em] text-zinc-500">
                          {row.label}
                        </dt>
                        <dd className="mt-1 break-words text-sm font-semibold text-zinc-950">
                          {row.value}
                        </dd>
                      </div>
                    ) : null,
                  )}
                </dl>
              </section>
            ) : null}

            <section
              aria-labelledby="profile-access-heading"
              className="rounded-3xl border border-zinc-200/80 bg-white p-5 shadow-sm sm:p-6"
            >
              <div className="flex items-center gap-3">
                <span className="flex size-10 items-center justify-center rounded-xl bg-red-50 text-red-700">
                  <ShieldCheck aria-hidden="true" className="size-5" />
                </span>
                <div>
                  <h2
                    id="profile-access-heading"
                    className="font-bold text-zinc-900"
                  >
                    Accès et sécurité
                  </h2>
                  <p className="mt-0.5 text-xs text-zinc-500">
                    Votre espace et votre session
                  </p>
                </div>
              </div>
              <div className="mt-5 flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-zinc-50 p-4">
                <div>
                  <p className="text-sm font-semibold text-zinc-900">
                    {roleLabel}
                  </p>
                  <p className="mt-1 text-xs leading-5 text-zinc-500">
                    {profileRoleDescriptions[profile.role]}
                  </p>
                </div>
                <Link
                  href={profileWorkspacePaths[profile.role]}
                  className="inline-flex h-10 shrink-0 items-center rounded-xl bg-zinc-950 px-4 text-sm font-semibold text-white transition hover:bg-zinc-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500"
                >
                  Accéder à mon espace
                </Link>
              </div>
              <div className="mt-5 flex flex-wrap items-center justify-between gap-4 border-t border-zinc-100 pt-5">
                <div>
                  <p className="text-sm font-semibold text-zinc-900">
                    Se déconnecter
                  </p>
                  <p className="mt-1 text-xs leading-5 text-zinc-500">
                    Fermez votre session sur cet appareil.
                  </p>
                </div>
                <LogoutButton className="h-11 rounded-xl border-rose-200 bg-white px-4 text-rose-700 hover:bg-rose-50 hover:text-rose-800" />
              </div>
            </section>
          </div>
        </div>
      </div>
    </>
  );
}
