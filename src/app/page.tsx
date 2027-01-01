import Image from "next/image";
import Link from "next/link";
import { ArrowRight, CalendarDays, MapPin, Music2, Ticket } from "lucide-react";

import { TicketAuthenticityCheck } from "@/components/storefront/ticket-authenticity-check";
import { StorefrontFooter, StorefrontHeader } from "@/components/storefront/storefront-header";

export const metadata = {
  title: "Aviator Music | Billetterie officielle",
  description: "Découvrez les événements Aviator Music et vérifiez l’authenticité de votre billet par son code.",
};

export default function Home() {
  return (
    <main className="min-h-screen bg-[#f7f5f0] text-zinc-950">
      <StorefrontHeader active="/" />
      <section className="relative isolate overflow-hidden bg-[#11110f] text-white">
        <div aria-hidden="true" className="absolute -left-40 -top-20 size-[28rem] rounded-full bg-red-600/20 blur-[110px]" />
        <div aria-hidden="true" className="absolute -right-32 bottom-0 size-[30rem] rounded-full bg-amber-400/15 blur-[120px]" />
        <div className="relative mx-auto grid max-w-7xl items-start gap-10 px-4 pb-12 pt-6 sm:gap-12 sm:px-6 sm:pb-14 sm:pt-8 lg:grid-cols-[1.1fr_0.9fr] lg:gap-16 lg:px-8 lg:pb-16 lg:pt-10">
          <div className="max-w-2xl">
            <span className="inline-flex items-center gap-2 rounded-full border border-amber-200/20 bg-white/5 px-4 py-2 text-[11px] font-bold uppercase tracking-[0.18em] text-amber-200">
              <span className="size-1.5 rounded-full bg-amber-300" /> Aviator Music · des événements dans toute la RDC
            </span>
            <h1 className="mt-7 text-5xl font-black leading-[0.98] tracking-[-0.055em] sm:text-6xl lg:text-7xl">
              La musique nous rassemble <span className="mt-2 block text-amber-300">partout en RDC.</span>
            </h1>
            <p className="mt-6 max-w-xl text-base leading-7 text-zinc-300 sm:text-lg sm:leading-8">
              Une célébration des talents, des voix et de la diversité musicale locale, dans un esprit de fraternité et de partage.
            </p>
            <div className="mt-9 flex flex-wrap items-center gap-3">
              <Link href="/billets" className="inline-flex h-12 items-center gap-2 rounded-full bg-amber-300 px-6 font-bold text-zinc-950 transition hover:bg-amber-200 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-amber-300">
                <Ticket aria-hidden="true" className="size-4" /> Réserver un billet
              </Link>
              <Link href="/festival" className="inline-flex h-12 items-center gap-2 rounded-full border border-white/20 px-6 font-semibold text-white transition hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white">
                Découvrir le festival <ArrowRight aria-hidden="true" className="size-4" />
              </Link>
            </div>
            <p className="mt-5 text-xs text-zinc-400">Billetterie officielle Aviator Music</p>
          </div>

          <div className="relative mx-auto w-full max-w-md">
            <div aria-hidden="true" className="absolute -inset-5 rounded-[2.5rem] bg-gradient-to-br from-amber-300/20 via-red-500/20 to-transparent blur-2xl" />
            <article className="relative overflow-hidden rounded-[2rem] border border-white/25 bg-gradient-to-br from-amber-300 via-orange-500 to-red-600 p-6 text-zinc-950 shadow-2xl sm:p-8">
              <div className="flex items-center justify-between text-xs font-black uppercase tracking-[0.18em]">
                <span>Aviator Music</span><Music2 aria-hidden="true" className="size-5" />
              </div>
              <div className="my-8 flex justify-center">
                <div className="rounded-[1.75rem] border border-white/70 bg-white/90 p-3 shadow-xl">
                  <Image src="/logo.jpg" alt="Logo Aviator Music" width={1080} height={1080} className="size-40 rounded-[1.25rem] object-cover sm:size-48" priority />
                </div>
              </div>
              <p className="text-xs font-black uppercase tracking-[0.18em] text-red-950/70">Festival · RDC</p>
              <h2 className="mt-2 text-3xl font-black tracking-tight sm:text-4xl">La musique nous rassemble</h2>
              <div className="mt-5 grid gap-2 text-sm font-semibold text-zinc-950/80">
                <span className="inline-flex items-center gap-2"><CalendarDays aria-hidden="true" className="size-4" /> Date annoncée sur la page Festival</span>
                <span className="inline-flex items-center gap-2"><MapPin aria-hidden="true" className="size-4" /> Événements dans toute la RDC</span>
              </div>
            </article>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6 sm:py-16 lg:px-8">
        <TicketAuthenticityCheck compact />
      </section>

      <section className="bg-white px-4 py-14 sm:px-6 lg:px-8">
        <div className="mx-auto grid max-w-7xl gap-4 md:grid-cols-3">
          {[
            { href: "/festival", title: "Le festival", text: "Découvre notre vision, l’événement à l’affiche et son programme.", icon: Music2 },
            { href: "/billets", title: "Billetterie", text: "Compare les catégories et réserve ton billet en quelques étapes.", icon: Ticket },
            { href: "/infos", title: "Infos pratiques", text: "Retrouve les étapes de réservation et les réponses utiles.", icon: CalendarDays },
          ].map(({ href, title, text, icon: Icon }) => (
            <Link key={href} href={href} className="group rounded-[1.5rem] border border-zinc-200 bg-[#f7f5f0] p-6 transition hover:-translate-y-0.5 hover:border-amber-400 hover:shadow-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-red-600">
              <Icon aria-hidden="true" className="size-6 text-red-700" />
              <h2 className="mt-5 text-xl font-black">{title}</h2>
              <p className="mt-2 text-sm leading-6 text-zinc-600">{text}</p>
              <span className="mt-5 inline-flex items-center gap-2 text-sm font-bold text-red-700">En savoir plus <ArrowRight aria-hidden="true" className="size-4 transition group-hover:translate-x-1" /></span>
            </Link>
          ))}
        </div>
      </section>
      <StorefrontFooter />
    </main>
  );
}
