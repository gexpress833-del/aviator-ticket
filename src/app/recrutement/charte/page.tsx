import Link from "next/link";
import { ArrowLeft, FileText } from "lucide-react";

import { StorefrontFooter, StorefrontHeader } from "@/components/storefront/storefront-header";
import {
  RECRUITMENT_CHARTER_SECTIONS,
  RECRUITMENT_CHARTER_TITLE,
  RECRUITMENT_CHARTER_VERSION,
} from "@/lib/recruitment/constants";

export const metadata = {
  title: "Charte des Ambassadeurs | Aviator Music",
  description:
    "Charte des Ambassadeurs Aviator Music : rôle, ventes, commissions, confidentialité, sécurité des billets et suspension.",
};

export default function RecruitmentCharterPage() {
  return (
    <main className="min-h-screen bg-[#f7f5f0] text-zinc-950">
      <StorefrontHeader active="/recrutement/charte" />

      <section className="bg-[#11110f] px-4 py-12 text-white sm:px-6 sm:py-16 lg:px-8">
        <div className="mx-auto max-w-4xl">
          <p className="inline-flex items-center gap-2 rounded-full border border-amber-200/20 bg-white/[0.06] px-3 py-1.5 text-xs font-bold uppercase tracking-[0.16em] text-amber-200">
            <FileText aria-hidden="true" className="size-4" />
            Version {RECRUITMENT_CHARTER_VERSION}
          </p>
          <h1 className="mt-5 text-3xl font-black leading-tight tracking-[-0.045em] sm:text-5xl">
            {RECRUITMENT_CHARTER_TITLE}
          </h1>
          <p className="mt-4 max-w-2xl text-sm leading-7 text-zinc-300 sm:text-base">
            L’acceptation de cette charte est obligatoire dès le dépôt de la candidature. La
            version acceptée et la date d’acceptation sont enregistrées dans ton dossier.
          </p>
        </div>
      </section>

      <section className="mx-auto max-w-4xl px-4 py-10 sm:px-6 lg:px-8 lg:py-14">
        <div className="space-y-4">
          {RECRUITMENT_CHARTER_SECTIONS.map((section) => (
            <article
              key={section.title}
              className="rounded-3xl border border-zinc-200/80 bg-white p-5 shadow-sm sm:p-7"
            >
              <h2 className="text-lg font-black tracking-tight text-zinc-950">{section.title}</h2>
              <p className="mt-3 text-sm leading-7 text-zinc-600">{section.body}</p>
            </article>
          ))}
        </div>

        <div className="mt-8 rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm leading-6 text-amber-950">
          En cochant la case d’acceptation dans le formulaire de candidature, tu confirmes avoir lu
          et accepté l’intégralité de la charte (version {RECRUITMENT_CHARTER_VERSION}), ainsi que
          le traitement de tes données décrit dans la{" "}
          <Link
            href="/confidentialite"
            className="font-bold underline underline-offset-4 hover:text-amber-800"
          >
            politique de confidentialité
          </Link>
          .
        </div>

        <Link
          href="/recrutement"
          className="mt-6 inline-flex h-11 items-center gap-2 rounded-xl bg-zinc-950 px-5 text-sm font-semibold text-white transition hover:bg-zinc-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500"
        >
          <ArrowLeft aria-hidden="true" className="size-4" />
          Retour au recrutement
        </Link>
      </section>

      <StorefrontFooter />
    </main>
  );
}
