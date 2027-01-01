import Link from "next/link";
import { connection } from "next/server";
import {
  ArrowRight,
  BadgeCheck,
  Camera,
  FileCheck2,
  ShieldCheck,
  Sparkles,
  UserRoundPlus,
} from "lucide-react";

import { RecruitmentApplicationForm } from "@/components/recruitment/recruitment-application-form";
import { StorefrontFooter, StorefrontHeader } from "@/components/storefront/storefront-header";
import { getPublicRecruitmentState } from "@/lib/recruitment/public";

export const metadata = {
  title: "Devenir Ambassadeur | Aviator Music",
  description:
    "Rejoins le réseau des Ambassadeurs Aviator Music : dépose ta candidature, suis son avancement et deviens vendeur officiel des événements Aviator Music.",
};

export default async function RecruitmentPage() {
  await connection();
  const state = await getPublicRecruitmentState();
  const canApply = state.available && state.isOpen && state.cloudinaryConfigured;

  return (
    <main className="min-h-screen bg-[#f7f5f0] text-zinc-950">
      <StorefrontHeader active="/recrutement" />

      <section className="bg-[#11110f] px-4 py-12 text-white sm:px-6 sm:py-16 lg:px-8">
        <div className="mx-auto max-w-5xl">
          <p className="inline-flex items-center gap-2 rounded-full border border-amber-200/20 bg-white/[0.06] px-3 py-1.5 text-xs font-bold uppercase tracking-[0.16em] text-amber-200">
            <Sparkles aria-hidden="true" className="size-4" />
            Ambassadeurs Aviator Music
          </p>
          <h1 className="mt-5 max-w-3xl text-4xl font-black leading-tight tracking-[-0.045em] sm:text-5xl">
            Deviens Ambassadeur Aviator Music
          </h1>
          <p className="mt-4 max-w-2xl text-sm leading-7 text-zinc-300 sm:text-base">
            Représente la billetterie officielle Aviator Music dans ta ville, accompagne les
            acheteurs et développe tes ventes avec un espace vendeur dédié. Dépose ta candidature
            ci-dessous : chaque étape se suit ensuite avec ton code de suivi confidentiel.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link
              href="/recrutement/suivi"
              className="inline-flex h-11 items-center gap-2 rounded-xl border border-white/15 bg-white/[0.06] px-4 text-sm font-semibold text-white transition hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300"
            >
              Suivre ma candidature
              <ArrowRight aria-hidden="true" className="size-4" />
            </Link>
            <Link
              href="/recrutement/charte"
              className="inline-flex h-11 items-center gap-2 rounded-xl border border-white/15 bg-white/[0.06] px-4 text-sm font-semibold text-white transition hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300"
            >
              Lire la charte
            </Link>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-5xl px-4 py-10 sm:px-6 lg:px-8 lg:py-14">
        <div className="mb-8 grid gap-3 sm:grid-cols-3">
          <div className="rounded-2xl border border-zinc-200/80 bg-white p-4 shadow-sm">
            <UserRoundPlus aria-hidden="true" className="size-5 text-amber-700" />
            <p className="mt-3 text-sm font-bold text-zinc-950">Candidature en ligne</p>
            <p className="mt-1 text-xs leading-5 text-zinc-600">
              Toutes les informations et les documents requis sont demandés dans un seul formulaire.
            </p>
          </div>
          <div className="rounded-2xl border border-zinc-200/80 bg-white p-4 shadow-sm">
            <Camera aria-hidden="true" className="size-5 text-amber-700" />
            <p className="mt-3 text-sm font-bold text-zinc-950">Captures caméra sécurisées</p>
            <p className="mt-1 text-xs leading-5 text-zinc-600">
              Carte d’électeur recto/verso et photo passeport prises directement par la caméra,
              stockées de façon privée.
            </p>
          </div>
          <div className="rounded-2xl border border-zinc-200/80 bg-white p-4 shadow-sm">
            <BadgeCheck aria-hidden="true" className="size-5 text-amber-700" />
            <p className="mt-3 text-sm font-bold text-zinc-950">Suivi confidentiel</p>
            <p className="mt-1 text-xs leading-5 text-zinc-600">
              Un code de suivi unique permet de voir l’étape en cours sans aucune donnée personnelle.
            </p>
          </div>
        </div>

        {canApply ? (
          <RecruitmentApplicationForm steps={state.steps} />
        ) : (
          <section className="rounded-[2rem] border border-zinc-200/80 bg-white p-6 shadow-xl shadow-zinc-900/5 sm:p-10">
            <span className="flex size-14 items-center justify-center rounded-2xl bg-zinc-100 text-zinc-700">
              <ShieldCheck aria-hidden="true" className="size-7" />
            </span>
            <p className="mt-6 text-xs font-black uppercase tracking-[0.2em] text-amber-800">
              Recrutement des Ambassadeurs
            </p>
            <h2 className="mt-2 text-2xl font-black tracking-[-0.03em] text-zinc-950 sm:text-3xl">
              {state.available && state.isOpen
                ? "Les candidatures sont momentanément indisponibles."
                : "Le recrutement est actuellement fermé."}
            </h2>
            <p className="mt-3 max-w-2xl text-sm leading-6 text-zinc-600">
              {state.available && state.isOpen
                ? "Le dépôt des documents n’est pas encore prêt. Merci de revenir un peu plus tard ou de contacter Aviator Music."
                : "Les candidatures Ambassadeurs Aviator Music ne sont pas ouvertes pour le moment. Reviens prochainement ou consulte les événements et la billetterie officielle en attendant."}
            </p>

            {state.available && state.isOpen && state.steps.length > 0 ? (
              <ol className="mt-6 grid gap-3 sm:grid-cols-2">
                {state.steps.map((step, index) => (
                  <li key={step.id} className="flex gap-3 rounded-2xl bg-zinc-50 p-3">
                    <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-zinc-950 text-xs font-black text-white">
                      {index + 1}
                    </span>
                    <div>
                      <p className="text-sm font-bold text-zinc-900">{step.name}</p>
                      {step.description ? (
                        <p className="mt-0.5 text-xs leading-5 text-zinc-600">{step.description}</p>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ol>
            ) : null}

            <div className="mt-6 flex flex-wrap gap-3">
              <Link
                href="/recrutement/suivi"
                className="inline-flex h-11 items-center gap-2 rounded-xl bg-zinc-950 px-5 text-sm font-semibold text-white transition hover:bg-zinc-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500"
              >
                Suivre ma candidature
              </Link>
              <Link
                href="/recrutement/charte"
                className="inline-flex h-11 items-center gap-2 rounded-xl border border-zinc-200 bg-white px-5 text-sm font-semibold text-zinc-700 transition hover:bg-zinc-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500"
              >
                <FileCheck2 aria-hidden="true" className="size-4" />
                Lire la charte des Ambassadeurs
              </Link>
              <Link
                href="/"
                className="inline-flex h-11 items-center gap-2 rounded-xl border border-zinc-200 bg-white px-5 text-sm font-semibold text-zinc-700 transition hover:bg-zinc-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500"
              >
                Retour à l’accueil
              </Link>
            </div>
          </section>
        )}

        <p className="mt-6 text-center text-xs leading-5 text-zinc-500">
          En déposant une candidature, tu acceptes la{" "}
          <Link
            href="/recrutement/charte"
            className="font-semibold text-zinc-700 underline underline-offset-4 hover:text-zinc-950"
          >
            charte des Ambassadeurs
          </Link>{" "}
          et la{" "}
          <Link
            href="/confidentialite"
            className="font-semibold text-zinc-700 underline underline-offset-4 hover:text-zinc-950"
          >
            politique de confidentialité
          </Link>
          .
        </p>
      </section>

      <StorefrontFooter />
    </main>
  );
}
