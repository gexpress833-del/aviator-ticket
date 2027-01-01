import Link from "next/link";
import { ArrowLeft } from "lucide-react";

import { TrackingLookup } from "@/components/recruitment/tracking-lookup";
import { StorefrontFooter, StorefrontHeader } from "@/components/storefront/storefront-header";

export const metadata = {
  title: "Suivi de candidature | Aviator Music",
  description:
    "Suis l’avancement de ta candidature Ambassadeur Aviator Music avec ton code de suivi confidentiel.",
};

type TrackingPageProps = {
  searchParams: Promise<{ code?: string }>;
};

export default async function RecruitmentTrackingPage({ searchParams }: TrackingPageProps) {
  const { code } = await searchParams;
  const initialCode = typeof code === "string" ? code.slice(0, 32) : "";

  return (
    <main className="min-h-screen bg-[#f7f5f0] text-zinc-950">
      <StorefrontHeader active="/recrutement/suivi" />

      <section className="bg-[#11110f] px-4 py-12 text-white sm:px-6 sm:py-16 lg:px-8">
        <div className="mx-auto max-w-4xl">
          <p className="text-xs font-black uppercase tracking-[0.22em] text-amber-300">
            Recrutement des Ambassadeurs
          </p>
          <h1 className="mt-4 text-4xl font-black leading-tight tracking-[-0.045em] sm:text-5xl">
            Suivre ma candidature
          </h1>
          <p className="mt-4 max-w-2xl text-sm leading-7 text-zinc-300 sm:text-base">
            Saisis ton code de suivi pour connaître l’étape en cours. Le suivi n’affiche ni ton nom,
            ni tes coordonnées, ni tes documents.
          </p>
        </div>
      </section>

      <section className="mx-auto max-w-4xl px-4 py-10 sm:px-6 lg:px-8 lg:py-14">
        <TrackingLookup initialCode={initialCode} />

        <div className="mt-8 flex flex-wrap gap-3">
          <Link
            href="/recrutement"
            className="inline-flex h-11 items-center gap-2 rounded-xl border border-zinc-200 bg-white px-5 text-sm font-semibold text-zinc-700 transition hover:bg-zinc-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500"
          >
            <ArrowLeft aria-hidden="true" className="size-4" />
            Retour au recrutement
          </Link>
          <Link
            href="/recrutement/charte"
            className="inline-flex h-11 items-center gap-2 rounded-xl border border-zinc-200 bg-white px-5 text-sm font-semibold text-zinc-700 transition hover:bg-zinc-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500"
          >
            Lire la charte des Ambassadeurs
          </Link>
        </div>
      </section>

      <StorefrontFooter />
    </main>
  );
}
