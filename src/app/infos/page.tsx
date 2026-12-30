import Link from "next/link";
import { ArrowRight, Check, CreditCard, Ticket, UserRound } from "lucide-react";

import { StorefrontFooter, StorefrontHeader } from "@/components/storefront/storefront-header";

export const metadata = {
  title: "Infos pratiques | Aviator Music",
  description: "Les étapes de réservation et les informations utiles de la billetterie Aviator Music.",
};

const steps = [
  { number: "01", title: "Choisis ton billet", description: "Compare les catégories, les tarifs et les places encore disponibles.", icon: Ticket },
  { number: "02", title: "Renseigne tes coordonnées", description: "Indique ton nom et ton numéro afin de préparer ta réservation.", icon: UserRound },
  { number: "03", title: "Vérifie et continue", description: "Relis le récapitulatif puis poursuis vers l’étape de paiement affichée.", icon: CreditCard },
];

export default function InfoPage() {
  return (
    <main className="min-h-screen bg-[#f7f5f0] text-zinc-950">
      <StorefrontHeader active="/infos" />
      <section className="bg-[#11110f] px-4 py-14 text-white sm:px-6 sm:py-16 lg:px-8">
        <div className="mx-auto max-w-7xl">
          <p className="text-xs font-black uppercase tracking-[0.22em] text-amber-300">À savoir avant de réserver</p>
          <h1 className="mt-4 max-w-3xl text-4xl font-black leading-tight tracking-[-0.045em] sm:text-5xl">Infos pratiques</h1>
          <p className="mt-4 max-w-2xl leading-7 text-zinc-300">Retrouve ici le parcours de réservation et les repères utiles pour acheter ton billet en toute confiance.</p>
        </div>
      </section>
      <section className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8 lg:py-14">
        <h2 className="text-2xl font-black">Comment réserver ?</h2>
        <div className="mt-6 grid gap-4 md:grid-cols-3">
          {steps.map(({ number, title, description, icon: Icon }) => (
            <article key={number} className="rounded-[1.5rem] border border-zinc-200 bg-white p-6">
              <div className="flex items-center justify-between"><span className="text-sm font-black tracking-[0.16em] text-red-700">{number}</span><Icon aria-hidden="true" className="size-5 text-zinc-500" /></div>
              <h3 className="mt-7 text-lg font-bold">{title}</h3>
              <p className="mt-3 text-sm leading-6 text-zinc-600">{description}</p>
            </article>
          ))}
        </div>
        <div className="mt-8 grid gap-4 lg:grid-cols-2">
          <article className="rounded-[1.5rem] border border-zinc-200 bg-white p-6">
            <h2 className="font-black">Vérifie l’authenticité du billet</h2>
            <p className="mt-2 text-sm leading-6 text-zinc-600">Saisis son code pour confirmer qu’il est enregistré, que son paiement est confirmé et qu’il correspond au bon événement. Cette consultation ne marque pas le billet comme utilisé.</p>
            <Link href="/disponibilite" className="mt-4 inline-flex items-center gap-2 text-sm font-bold text-red-700">Vérifier un billet <ArrowRight aria-hidden="true" className="size-4" /></Link>
          </article>
          <article className="rounded-[1.5rem] border border-zinc-200 bg-white p-6">
            <h2 className="font-black">Après la réservation</h2>
            <p className="mt-2 text-sm leading-6 text-zinc-600">Conserve les informations de confirmation affichées à la fin du parcours. Ne partage jamais le QR code ou le code de ton billet : ils servent au contrôle d’accès.</p>
            <p className="mt-4 inline-flex items-center gap-2 text-sm font-semibold text-zinc-700"><Check aria-hidden="true" className="size-4 text-emerald-700" /> Un billet valide ne peut être utilisé qu’une seule fois.</p>
          </article>
        </div>
        <Link href="/billets" className="mt-8 inline-flex h-12 items-center gap-2 rounded-full bg-red-700 px-6 font-bold text-white transition hover:bg-red-800">Voir les billets <ArrowRight aria-hidden="true" className="size-4" /></Link>
      </section>
      <StorefrontFooter />
    </main>
  );
}
