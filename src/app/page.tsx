import Image from "next/image";
import Link from "next/link";
import { ArrowRight, CalendarDays, MapPin, Music2, Ticket } from "lucide-react";

import { TicketAuthenticityCheck } from "@/components/storefront/ticket-authenticity-check";
import { StorefrontFooter, StorefrontHeader } from "@/components/storefront/storefront-header";
import { formatEventDate, getFeaturedEvent } from "@/lib/events/public-events";

export const metadata = {
  title: "Aviator Music | Billetterie officielle",
  description: "Billetterie officielle Aviator Music : réserve ta place pour les événements et spectacles Aviator Music en RDC et vérifie l’authenticité de ton billet.",
};

export default async function Home() {
  const event = await getFeaturedEvent();
  const eventDate = formatEventDate(event?.starts_at);

  return (
    <main className="min-h-screen bg-[#f7f5f0] text-zinc-950">
      <StorefrontHeader active="/" />
      <section className="relative isolate overflow-hidden bg-[#11110f] text-white">
        <div aria-hidden="true" className="absolute -left-40 -top-20 size-[28rem] rounded-full bg-red-600/20 blur-[110px]" />
        <div aria-hidden="true" className="absolute -right-32 bottom-0 size-[30rem] rounded-full bg-amber-400/15 blur-[120px]" />
        <div className="relative mx-auto grid max-w-7xl items-start gap-10 px-4 pb-12 pt-6 sm:gap-12 sm:px-6 sm:pb-14 sm:pt-8 lg:grid-cols-[1.1fr_0.9fr] lg:gap-16 lg:px-8 lg:pb-16 lg:pt-10">
          <div className="max-w-2xl">
            <span className="inline-flex items-center gap-2 rounded-full border border-amber-200/20 bg-white/5 px-4 py-2 text-[11px] font-bold uppercase tracking-[0.18em] text-amber-200">
              <span className="size-1.5 rounded-full bg-amber-300" /> Aviator Music · Billetterie officielle
            </span>
            <h1 className="mt-7 text-4xl font-black leading-[1.02] tracking-[-0.05em] sm:text-5xl lg:text-6xl">
              Tous rendez-vous Aviator Music, <span className="mt-2 block text-amber-300">au même endroit, avec une seule billetterie.</span>
            </h1>
            <p className="mt-6 max-w-xl text-base leading-7 text-zinc-300 sm:text-lg sm:leading-8">
              Concerts, spectacles et grands rendez-vous : découvre les prochains événements Aviator Music en RDC et réserve ta place en quelques étapes, en toute confiance.
            </p>
            <div className="mt-9 flex flex-wrap items-center gap-3">
              <Link href="/billets" className="inline-flex h-12 items-center gap-2 rounded-full bg-amber-300 px-6 font-bold text-zinc-950 transition hover:bg-amber-200 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-amber-300">
                <Ticket aria-hidden="true" className="size-4" /> Réserver ma place
              </Link>
              <Link href="/festival" className="inline-flex h-12 items-center gap-2 rounded-full border border-white/20 px-6 font-semibold text-white transition hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white">
                Voir l’événement à l’affiche <ArrowRight aria-hidden="true" className="size-4" />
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
              <div className="my-6 flex justify-center sm:my-7">
                <div className="rounded-[1.75rem] border border-white/70 bg-white/90 p-3 shadow-xl">
                  <Image src="/logo.jpg" alt="Logo Aviator Music" width={1080} height={1080} className="size-36 rounded-[1.25rem] object-cover sm:size-44" priority />
                </div>
              </div>
              <p className="text-xs font-black uppercase tracking-[0.18em] text-red-950/70">À l’affiche</p>
              <h2 className="mt-2 text-3xl font-black leading-tight tracking-tight">
                {event?.name ?? "Les événements Aviator Music"}
              </h2>
              <div className="mt-5 grid gap-2 text-sm font-semibold text-zinc-950/80">
                <span className="inline-flex items-center gap-2"><CalendarDays aria-hidden="true" className="size-4 shrink-0" /> {eventDate ?? "Date à confirmer"}</span>
                <span className="inline-flex items-center gap-2"><MapPin aria-hidden="true" className="size-4 shrink-0" /> {event?.location || "République démocratique du Congo"}</span>
              </div>
              <Link href="/festival" className="mt-6 inline-flex items-center gap-2 rounded-full text-sm font-black text-red-950 underline-offset-4 transition hover:underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-red-950">
                Découvrir l’événement <ArrowRight aria-hidden="true" className="size-4" />
              </Link>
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
            { href: "/festival", title: "À l’affiche", text: "Découvre l’événement du moment : son histoire, sa date et son lieu.", icon: Music2 },
            { href: "/billets", title: "Billetterie", text: "Compare les catégories et réserve ta place pour l’événement à l’affiche.", icon: Ticket },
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
