import { CalendarDays, MapPin, Music2 } from "lucide-react";

import { StorefrontFooter, StorefrontHeader } from "@/components/storefront/storefront-header";
import { createClient } from "@/lib/supabase/server";

export const instant = false;

export const metadata = {
  title: "Le festival | Aviator Music",
  description: "La vision, la programmation et les informations sur le festival Aviator Music.",
};

export default async function FestivalPage() {
  const supabase = await createClient();
  const { data: event } = await supabase
    .from("events")
    .select("name, location, description, starts_at")
    .eq("status", "published")
    .order("starts_at", { ascending: true, nullsFirst: false })
    .limit(1)
    .maybeSingle();
  const startsAtLabel = event?.starts_at
    ? new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeStyle: "short" }).format(new Date(event.starts_at))
    : "Date à confirmer";

  return (
    <main className="min-h-screen bg-[#f7f5f0] text-zinc-950">
      <StorefrontHeader active="/festival" />
      <section className="bg-[#11110f] px-4 py-16 text-white sm:px-6 sm:py-20 lg:px-8">
        <div className="mx-auto max-w-7xl">
          <p className="text-xs font-black uppercase tracking-[0.22em] text-amber-300">Aviator Music</p>
          <h1 className="mt-4 max-w-4xl text-4xl font-black leading-tight tracking-[-0.045em] sm:text-6xl">Un festival qui rassemble les peuples</h1>
          <p className="mt-5 max-w-2xl text-base leading-7 text-zinc-300 sm:text-lg">
            Une célébration des talents, des grâces et des richesses artistiques de chaque région de la République démocratique du Congo.
          </p>
        </div>
      </section>
      <section className="mx-auto grid max-w-7xl gap-6 px-4 py-12 sm:px-6 lg:grid-cols-[1.1fr_0.9fr] lg:px-8 lg:py-16">
        <article className="rounded-[1.75rem] border border-zinc-200 bg-white p-6 sm:p-8">
          <div className="flex size-11 items-center justify-center rounded-2xl bg-red-100 text-red-700"><Music2 aria-hidden="true" className="size-5" /></div>
          <h2 className="mt-5 text-2xl font-black">Notre vision</h2>
          <p className="mt-4 leading-7 text-zinc-600">
            À travers la musique, les talents et le partage, le festival crée un espace de rencontre entre les peuples de la République démocratique du Congo, favorisant la fraternité, la cohésion nationale et l’amour du prochain, dans l’unité en Christ.
          </p>
          <p className="mt-4 leading-7 text-zinc-600">Son message est universel : <strong>« Aime ton prochain comme toi-même. »</strong></p>
          {event?.description ? <p className="mt-5 border-t border-zinc-100 pt-5 leading-7 text-zinc-600">{event.description}</p> : null}
        </article>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-1">
          <article className="rounded-[1.75rem] border border-zinc-200 bg-white p-6">
            <CalendarDays aria-hidden="true" className="size-6 text-amber-700" />
            <h2 className="mt-4 font-bold">La date</h2>
            <p className="mt-2 text-sm leading-6 text-zinc-600">{event ? startsAtLabel : "Prochainement annoncée"}</p>
          </article>
          <article className="rounded-[1.75rem] border border-zinc-200 bg-white p-6">
            <MapPin aria-hidden="true" className="size-6 text-red-700" />
            <h2 className="mt-4 font-bold">Le lieu</h2>
            <p className="mt-2 text-sm leading-6 text-zinc-600">{event?.location || "Mbujimayi, République démocratique du Congo"}</p>
          </article>
        </div>
      </section>
      <StorefrontFooter />
    </main>
  );
}
