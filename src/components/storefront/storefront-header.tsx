import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "lucide-react";

import { StorefrontNavigation } from "@/components/storefront/storefront-navigation";

export function StorefrontHeader({ active }: { active?: string }) {
  return (
    <header className="sticky top-0 z-50 border-b border-white/10 bg-[#11110f]/95 text-white backdrop-blur-xl">
      <div className="relative mx-auto flex max-w-7xl items-center justify-between gap-2 px-3 py-3 sm:gap-4 sm:px-6 lg:px-8">
        <Link
          href="/"
          className="flex shrink-0 items-center gap-3 rounded-xl focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-amber-300"
        >
          <Image
            src="/logo.jpg"
            alt=""
            width={1080}
            height={1080}
            className="size-10 rounded-xl object-cover sm:size-11"
            priority
          />
          <span className="leading-none">
            <span className="block text-sm font-black tracking-[0.16em]">
              AVIATOR <span className="text-amber-300">MUSIC</span>
            </span>
            <span className="mt-1.5 block text-[9px] font-medium tracking-[0.2em] text-zinc-400">
              BILLETTERIE OFFICIELLE
            </span>
          </span>
        </Link>

        <StorefrontNavigation active={active} />

        <Link
          href="/billets"
          className="hidden h-10 shrink-0 items-center gap-2 rounded-full bg-amber-300 px-4 text-sm font-bold text-zinc-950 transition hover:bg-amber-200 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-amber-300 xl:inline-flex"
        >
          Réserver <ArrowRight aria-hidden="true" className="size-4" />
        </Link>
      </div>
    </header>
  );
}

export function StorefrontFooter() {
  return (
    <footer className="bg-[#11110f] px-4 py-8 text-white sm:px-6 lg:px-8">
      <div className="mx-auto flex max-w-7xl flex-col gap-4 text-sm sm:flex-row sm:items-center sm:justify-between">
        <Link href="/" className="font-bold tracking-[0.12em]">
          AVIATOR <span className="text-amber-300">MUSIC</span>
        </Link>
        <p className="text-zinc-400">La billetterie officielle des événements Aviator Music.</p>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
          <Link href="/recrutement" className="text-zinc-300 transition hover:text-amber-300">
            Devenir Ambassadeur
          </Link>
          <Link href="/recrutement/suivi" className="text-zinc-300 transition hover:text-amber-300">
            Suivre ma candidature
          </Link>
          <Link href="/confidentialite" className="text-zinc-300 transition hover:text-amber-300">
            Confidentialité
          </Link>
          <Link href="/infos" className="text-zinc-300 transition hover:text-amber-300">
            Aide & infos pratiques
          </Link>
        </div>
      </div>
    </footer>
  );
}
